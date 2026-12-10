import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

const config = [
  ...nextVitals,
  ...nextTypescript,
  { ignores: ["**/.next/**", "**/next-env.d.ts", "**/node_modules/**"] },
  { settings: { next: { rootDir: ["frontend/", "backend/"] } } },
];

export default config;
