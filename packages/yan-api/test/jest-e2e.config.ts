import type { Config } from 'jest';
import baseConfig from '../src/jest.config';

const config: Config = {
  ...baseConfig,
  rootDir: __dirname,
  testMatch: ['**/*.e2e-spec.ts'],
};

export default config;
