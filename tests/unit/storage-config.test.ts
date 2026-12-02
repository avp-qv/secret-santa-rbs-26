import { describe, expect, it } from "vitest";
import { storageConfig } from "@/lib/storage-config";

const neonVars = {
  NEON_STORAGE_ENDPOINT: "https://br-x.storage.c-5.ap-southeast-1.aws.neon.tech",
  NEON_STORAGE_ACCESS_KEY_ID: "nak_neon",
  NEON_STORAGE_SECRET_ACCESS_KEY: "nsk_neon",
};
// What AWS Lambda (under Vercel) puts in every function's environment.
const lambdaVars = {
  VERCEL: "1",
  AWS_LAMBDA_FUNCTION_NAME: "fn",
  AWS_ACCESS_KEY_ID: "ASIA_lambda",
  AWS_SECRET_ACCESS_KEY: "lambda-secret",
  AWS_SESSION_TOKEN: "lambda-token",
  AWS_REGION: "us-east-1",
};

describe("storageConfig", () => {
  it("uses the NEON_STORAGE_* keys, with the region taken from the endpoint", () => {
    expect(storageConfig({ ...lambdaVars, ...neonVars })).toEqual({
      endpoint: neonVars.NEON_STORAGE_ENDPOINT,
      region: "ap-southeast-1",
      accessKeyId: "nak_neon",
      secretAccessKey: "nsk_neon",
    });
  });

  it("never signs with the platform's own AWS keys on Vercel", () => {
    expect(() => storageConfig({ ...lambdaVars, AWS_ENDPOINT_URL_S3: neonVars.NEON_STORAGE_ENDPOINT })).toThrow(
      "set NEON_STORAGE_ENDPOINT, NEON_STORAGE_ACCESS_KEY_ID, NEON_STORAGE_SECRET_ACCESS_KEY",
    );
    expect(() => storageConfig({ ...lambdaVars, NEON_STORAGE_ENDPOINT: neonVars.NEON_STORAGE_ENDPOINT })).toThrow(
      "set NEON_STORAGE_ACCESS_KEY_ID, NEON_STORAGE_SECRET_ACCESS_KEY",
    );
  });

  it("falls back to what neon env pull writes on a developer's machine", () => {
    expect(
      storageConfig({
        AWS_ENDPOINT_URL_S3: neonVars.NEON_STORAGE_ENDPOINT,
        AWS_ACCESS_KEY_ID: "nak_local",
        AWS_SECRET_ACCESS_KEY: "nsk_local",
        AWS_REGION: "ap-southeast-1",
      }),
    ).toMatchObject({ accessKeyId: "nak_local", secretAccessKey: "nsk_local", region: "ap-southeast-1" });
  });

  it("names missing variables without echoing any value", () => {
    try {
      storageConfig({ NEON_STORAGE_ACCESS_KEY_ID: "nak_secret_value" });
      expect.unreachable();
    } catch (err) {
      expect(String(err)).not.toContain("nak_secret_value");
    }
  });
});
