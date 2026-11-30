import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type postgres from "postgres";
import type { SessionUser } from "@/lib/server/auth/sessions";
import {
  addOption,
  castVote,
  getAdminPoll,
  getPoll,
  POLLS,
  removeOption,
  updateOption,
  updateVoting,
  type Poll,
  type ResultsVisibility,
} from "@/lib/server/polls";
import { closeAppDb, ownerSql } from "../helpers/db";
import { freshEvent, resetEvent } from "../helpers/draw";

// Dinner and team activity voting share one implementation; every rule is
// checked against both polls.
const TABLES: Record<Poll, { options: string; votes: string; status: string; closesAt: string; visibility: string }> = {
  dinner: {
    options: "dinner_options",
    votes: "dinner_votes",
    status: "voting_status",
    closesAt: "voting_closes_at",
    visibility: "vote_results_visibility",
  },
  activity: {
    options: "activity_options",
    votes: "activity_votes",
    status: "activity_voting_status",
    closesAt: "activity_voting_closes_at",
    visibility: "activity_results_visibility",
  },
};

let owner: postgres.Sql;
let admin: SessionUser;
let players: SessionUser[];
let optionIds: string[];

async function resetPolls() {
  for (const t of Object.values(TABLES)) {
    await owner`DELETE FROM santa.${owner(t.options)}`;
    await owner`
      UPDATE santa.event_settings
      SET ${owner(t.status)} = 'not_started', ${owner(t.closesAt)} = NULL, ${owner(t.visibility)} = 'after_close'`;
  }
}

beforeAll(() => {
  owner = ownerSql();
});

afterAll(async () => {
  await resetPolls();
  await resetEvent(owner);
  await owner.end();
  await closeAppDb();
});

describe.each(POLLS)("%s poll", (poll) => {
  const t = TABLES[poll];

  beforeEach(async () => {
    ({ admin, players } = await freshEvent(owner, 5));
    await resetPolls();
    for (const label of ["Biryani place", "Pizza", "South Indian thali"]) {
      await addOption(poll, admin, { label, description: "" });
    }
    optionIds = (await getAdminPoll(poll, admin)).results.options.map((o) => o.id);
  });

  const open = (visibility: ResultsVisibility = "after_close", closesAt = "") =>
    updateVoting(poll, admin, { status: "open", closesAt, visibility });
  const close = (visibility: ResultsVisibility = "after_close") => updateVoting(poll, admin, { status: "closed", closesAt: "", visibility });

  describe("voting", () => {
    it("is refused before it starts and after it closes", async () => {
      await expect(castVote(poll, players[1], optionIds[0])).rejects.toThrow("hasn't started");
      await open();
      await castVote(poll, players[1], optionIds[0]);
      await close();
      await expect(castVote(poll, players[1], optionIds[1])).rejects.toThrow("has closed");
    });

    it("one vote per person, changeable while open", async () => {
      await open();
      await castVote(poll, players[1], optionIds[0]);
      await castVote(poll, players[1], optionIds[2]);
      await Promise.all([castVote(poll, players[2], optionIds[1]), castVote(poll, players[2], optionIds[1]), castVote(poll, players[2], optionIds[0])]);
      expect(await owner`SELECT 1 FROM santa.${owner(t.votes)} WHERE user_id = ${players[1].id}`).toHaveLength(1);
      expect(await owner`SELECT 1 FROM santa.${owner(t.votes)} WHERE user_id = ${players[2].id}`).toHaveLength(1);
      expect((await getPoll(poll, players[1])).myVote).toBe(optionIds[2]);
    });

    it("closes by itself once the deadline passes", async () => {
      await open("after_close", "2099-01-01T10:00");
      await castVote(poll, players[1], optionIds[0]);
      await owner`UPDATE santa.event_settings SET ${owner(t.closesAt)} = now() - interval '1 minute'`;
      expect((await getPoll(poll, players[1])).status).toBe("closed");
      await expect(castVote(poll, players[1], optionIds[1])).rejects.toThrow("has closed");
    });

    it("rejects unknown or removed options and non-members", async () => {
      await open();
      await expect(castVote(poll, players[1], "nope")).rejects.toThrow("pick one");
      await expect(castVote(poll, players[1], "00000000-0000-4000-8000-000000000000")).rejects.toThrow("no longer available");
      await expect(castVote(poll, { ...players[1], status: "pending" }, optionIds[0])).rejects.toThrow("can't do that yet");
    });
  });

  describe("results visibility", () => {
    it("after_close: hidden while open, shown to everyone once closed", async () => {
      await open("after_close");
      await castVote(poll, players[1], optionIds[0]);
      expect((await getPoll(poll, players[1])).results).toBeNull();
      await close("after_close");
      expect((await getPoll(poll, players[2])).results?.totalVotes).toBe(1);
    });

    it("after_vote: shown to people who have voted, and to everyone after close", async () => {
      await open("after_vote");
      await castVote(poll, players[1], optionIds[0]);
      expect((await getPoll(poll, players[1])).results?.totalVotes).toBe(1);
      expect((await getPoll(poll, players[2])).results).toBeNull();
      await close("after_vote");
      expect((await getPoll(poll, players[2])).results?.totalVotes).toBe(1);
    });

    it("hidden: members never see results, admins always do", async () => {
      await open("hidden");
      await castVote(poll, players[1], optionIds[1]);
      await close("hidden");
      expect((await getPoll(poll, players[1])).results).toBeNull();
      const adminView = await getAdminPoll(poll, admin);
      expect(adminView.results.options.find((o) => o.id === optionIds[1])?.votes).toBe(1);
    });

    it("counts only, never who voted; disabled accounts' votes drop out", async () => {
      await open();
      await castVote(poll, players[1], optionIds[0]);
      await castVote(poll, players[2], optionIds[0]);
      await castVote(poll, players[3], optionIds[1]);
      await owner`UPDATE santa.users SET status = 'disabled' WHERE id = ${players[3].id}`;
      await close();
      const { results } = await getPoll(poll, players[1]);
      expect(results?.options.map((o) => o.votes)).toEqual([2, 0, 0]);
      expect(results?.totalVotes).toBe(2);
      const json = JSON.stringify(results) + JSON.stringify(await getAdminPoll(poll, admin));
      for (const p of players) {
        expect(json).not.toContain(p.id);
        expect(json).not.toContain(p.username);
      }
    });
  });

  describe("admin", () => {
    it("manages options and voting; members can't", async () => {
      await expect(addOption(poll, players[1], { label: "Mine", description: "" })).rejects.toThrow("Only admins");
      await expect(updateVoting(poll, players[1], { status: "open", closesAt: "", visibility: "hidden" })).rejects.toThrow("Only admins");
      await expect(getAdminPoll(poll, players[1])).rejects.toThrow("Only admins");

      await updateOption(poll, admin, optionIds[0], { label: "Biryani (Paradise)", description: "Near the office" });
      expect((await getPoll(poll, players[1])).options[0]).toMatchObject({ label: "Biryani (Paradise)", description: "Near the office" });
      await expect(addOption(poll, admin, { label: "  ", description: "" })).rejects.toThrow("name the option");
    });

    it("removing an option clears its votes so those people can vote again", async () => {
      await open();
      await castVote(poll, players[1], optionIds[0]);
      expect(await removeOption(poll, admin, optionIds[0])).toEqual({ clearedVotes: 1 });
      expect((await getPoll(poll, players[1])).myVote).toBeNull();
      await castVote(poll, players[1], optionIds[1]);
    });

    it("needs two options to open and refuses a deadline in the past", async () => {
      await removeOption(poll, admin, optionIds[0]);
      await removeOption(poll, admin, optionIds[1]);
      await expect(open()).rejects.toThrow("at least two options");
      await addOption(poll, admin, { label: "Back again", description: "" });
      await expect(open("after_close", "2020-01-01T10:00")).rejects.toThrow("in the past");
      await expect(updateVoting(poll, admin, { status: "open", closesAt: "soon", visibility: "after_close" })).rejects.toThrow("valid date");
      await open();
    });

    it("audits changes without recording anyone's vote", async () => {
      await open("after_vote");
      const rows = await owner`SELECT action, metadata FROM santa.audit_log WHERE actor_id = ${admin.id} AND action LIKE ${poll + ".%"} ORDER BY id`;
      expect(rows.map((r) => r.action)).toEqual([`${poll}.option_added`, `${poll}.option_added`, `${poll}.option_added`, `${poll}.voting_updated`]);
      expect(rows.at(-1)!.metadata).toEqual({ status: "open", visibility: "after_vote", deadline: false });
    });
  });

});

describe("the two polls", () => {
  beforeEach(async () => {
    ({ admin, players } = await freshEvent(owner, 3));
    await resetPolls();
  });

  it("are independent: options, votes and status don't leak between them", async () => {
    for (const poll of POLLS) {
      await addOption(poll, admin, { label: `${poll} A`, description: "" });
      await addOption(poll, admin, { label: `${poll} B`, description: "" });
    }
    await updateVoting("dinner", admin, { status: "open", closesAt: "", visibility: "after_vote" });
    const dinner = await getPoll("dinner", players[1]);
    expect(dinner.options.map((o) => o.label)).toEqual(["dinner A", "dinner B"]);
    expect((await getPoll("activity", players[1])).status).toBe("not_started");

    await castVote("dinner", players[1], dinner.options[0].id);
    await expect(castVote("activity", players[1], dinner.options[0].id)).rejects.toThrow("hasn't started");
    await updateVoting("activity", admin, { status: "open", closesAt: "", visibility: "after_vote" });
    // A dinner option is not an activity option.
    await expect(castVote("activity", players[1], dinner.options[0].id)).rejects.toThrow("no longer available");
    expect((await getPoll("activity", players[1])).myVote).toBeNull();
    expect((await getPoll("dinner", players[1])).myVote).toBe(dinner.options[0].id);
  });

  it("rejects an unknown poll", async () => {
    await expect(getPoll("nope" as Poll, players[1])).rejects.toThrow("Unknown poll");
    await expect(castVote("__proto__" as Poll, players[1], "00000000-0000-4000-8000-000000000000")).rejects.toThrow("Unknown poll");
  });
});
