module.exports = {
  testEnvironment: 'node',
  setupFiles: ['<rootDir>/tests/setup-env.js'],
  verbose: true,
  detectOpenHandles: true,
  forceExit: true,
  coveragePathIgnorePatterns: ['/node_modules/'],
};
  