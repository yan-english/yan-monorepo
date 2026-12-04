import type { Config } from 'jest';
import { dirname, resolve } from 'path';

// Resolve from the API's Jest so the workspace's older Node environment is not picked up.
const jestCli = require.resolve('jest-cli', {
  paths: [dirname(require.resolve('jest'))],
});
const jestConfig = require.resolve('jest-config', {
  paths: [dirname(jestCli)],
});

const config: Config = {
  rootDir: __dirname,
  testEnvironment: require.resolve('jest-environment-node', {
    paths: [dirname(jestConfig)],
  }),
  transform: {
    '^.+\\.ts$': [
      'ts-jest',
      { tsconfig: resolve(__dirname, '../tsconfig.test.json') },
    ],
  },
  testMatch: ['**/?(*.)+(spec|test).ts'],
  moduleFileExtensions: ['ts', 'js', 'json', 'node'],
};

export default config;
