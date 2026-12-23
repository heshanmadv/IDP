#!/usr/bin/env node
// Runs the TypeScript source directly, so there is no build step.
require('@backstage/cli/config/nodeTransform.cjs');
require('../src/cli').main(
  process.argv.slice(2),
  require('path').resolve(__dirname, '../../../..'),
);
