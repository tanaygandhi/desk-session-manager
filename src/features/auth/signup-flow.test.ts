import { describe, expect, it } from "vitest";

import {
  hasErrors,
  isValidEmail,
  normalizeDetails,
  signInErrorMessage,
  signupErrorMessage,
  validateDetails,
  validatePasswordStep,
} from "./signup-flow";

describe("isValidEmail", () => {
  it("accepts ordinary addresses, with surrounding spaces", () => {
    expect(isValidEmail("owner@cafe.com")).toBe(true);
    expect(isValidEmail("  a.b+tag@mail.co.in ")).toBe(true);
  });

  it("rejects obviously broken ones", () => {
    for (const bad of ["", "owner", "owner@", "@cafe.com", "owner@cafe", "a b@cafe.com"])
      expect(isValidEmail(bad)).toBe(false);
  });
});

describe("normalizeDetails", () => {
  it("trims, collapses spaces in the name and lower-cases the email", () => {
    expect(normalizeDetails({ name: "  Tanay   G. ", email: " Owner@Cafe.COM " })).toEqual({
      name: "Tanay G.",
      email: "owner@cafe.com",
    });
  });
});

describe("validateDetails", () => {
  it("passes a real name and email", () => {
    expect(hasErrors(validateDetails({ name: "Tanay G.", email: "t@cafe.com" }))).toBe(false);
  });

  it("flags each field on its own", () => {
    expect(validateDetails({ name: "", email: "t@cafe.com" })).toEqual({
      name: "Enter your full name",
    });
    expect(validateDetails({ name: "Tanay", email: "" })).toEqual({ email: "Enter your email" });
    expect(validateDetails({ name: "Tanay", email: "nope" })).toEqual({
      email: "Enter a valid email address",
    });
  });

  it("treats a whitespace-only or one-letter name as missing", () => {
    expect(validateDetails({ name: "   ", email: "t@cafe.com" }).name).toBeDefined();
    expect(validateDetails({ name: "T", email: "t@cafe.com" }).name).toBeDefined();
  });

  it("rejects an absurdly long name", () => {
    expect(validateDetails({ name: "x".repeat(81), email: "t@cafe.com" }).name).toBe(
      "Name is too long",
    );
  });
});

describe("validatePasswordStep", () => {
  it("needs a strong password first, then the Terms box", () => {
    expect(validatePasswordStep("short1", true)).toMatch(/at least 8/);
    expect(validatePasswordStep("longenough", true)).toMatch(/at least 8/); // no digit
    expect(validatePasswordStep("longenough1", false)).toMatch(/Terms/);
    expect(validatePasswordStep("longenough1", true)).toBeNull();
  });
});

describe("signupErrorMessage", () => {
  it("recognises an existing account so the form can offer Sign in", () => {
    expect(signupErrorMessage("Email already registered")).toEqual({
      message: "That email already has an account",
      alreadyRegistered: true,
    });
    expect(signupErrorMessage("User already exists").alreadyRegistered).toBe(true);
  });

  it("maps rate limiting and keeps password wording from Supabase", () => {
    expect(signupErrorMessage("email rate limit exceeded").message).toMatch(/Too many attempts/);
    expect(signupErrorMessage("Password should be at least 8 characters").message).toBe(
      "Password should be at least 8 characters",
    );
  });

  it("falls back to a generic message", () => {
    expect(signupErrorMessage("").message).toBe("Could not create account");
  });
});

describe("signInErrorMessage", () => {
  it("tells an unconfirmed account to confirm, not that the password is wrong", () => {
    expect(signInErrorMessage("Email not confirmed")).toMatch(/confirm your email/);
    expect(signInErrorMessage("Invalid login credentials")).toBe("Invalid email or password");
    expect(signInErrorMessage("Failed to fetch")).toMatch(/No connection/);
    expect(signInErrorMessage("Request rate limit reached")).toMatch(/Too many/);
    expect(signInErrorMessage("something else")).toMatch(/Couldn't sign in/);
  });
});
