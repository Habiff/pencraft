import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: process.env.PENCRAFT_WORKER_NAME ?? "pencraft-cloud-test",
    entrypoint: "./worker.mjs",
    compatibilityDate: "2026-09-29",
    env: {
      DB: bindings.d1({ name: process.env.PENCRAFT_D1_NAME ?? "pencraft-cloud-test" }),
      PUBLIC_ORIGIN: bindings.text(process.env.PENCRAFT_PUBLIC_ORIGIN ?? ""),
      GITHUB_CLIENT_ID: bindings.text(process.env.PENCRAFT_GITHUB_CLIENT_ID ?? ""),
      UPSTREAM_URL: bindings.text(process.env.PENCRAFT_UPSTREAM_URL ?? "https://proxy.habiff.si/v1/chat/completions"),
      UPSTREAM_MODEL: bindings.text(process.env.PENCRAFT_UPSTREAM_MODEL ?? "ergo"),
      SIMULATED_UPSTREAM: bindings.text(process.env.PENCRAFT_SIMULATED_UPSTREAM ?? ""),
      CREDIT_PACKS: bindings.text(process.env.PENCRAFT_CREDIT_PACKS ??
        '[{"id":"starter","credits":500,"amountCents":500},{"id":"plus","credits":2500,"amountCents":2000}]'),
      CREDITS_PER_1000_TOKENS: bindings.text(process.env.PENCRAFT_CREDITS_PER_1000_TOKENS ?? "1"),
      MARKUP_BPS: bindings.text(process.env.PENCRAFT_MARKUP_BPS ?? "0"),
      REQUESTS_PER_MINUTE: bindings.text(process.env.PENCRAFT_REQUESTS_PER_MINUTE ?? "30"),
      GITHUB_CLIENT_SECRET: bindings.secret(),
      SESSION_SECRET: bindings.secret(),
      STRIPE_MODE: bindings.text(process.env.PENCRAFT_STRIPE_MODE ?? "test"),
      STRIPE_ACCOUNT_ID: bindings.text(process.env.PENCRAFT_STRIPE_ACCOUNT_ID ?? ""),
      STRIPE_SECRET_KEY: bindings.secret(),
      STRIPE_WEBHOOK_SECRET: bindings.secret(),
      UPSTREAM_API_KEY: bindings.secret(),
    },
  },
});
