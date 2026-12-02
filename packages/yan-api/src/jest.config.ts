import { dirname } from 'path';

// Resolve from the API's Jest so the workspace's older Node environment is not picked up.
const jestCli = require.resolve('jest-cli', {
  paths: [dirname(require.resolve('jest'))],
});
const jestConfig = require.resolve('jest-config', {
  paths: [dirname(jestCli)],
});

module.exports = {
  preset: 'ts-jest',
  testEnvironment: require.resolve('jest-environment-node', {
    paths: [dirname(jestConfig)],
  }),
  transform: {
    '^.+\\.ts$': 'ts-jest',
  },
  testMatch: ['**/?(*.)+(spec|test).ts'],
  moduleFileExtensions: ['ts', 'js', 'json', 'node'],
};
