const test = require('node:test')
const assert = require('node:assert/strict')
const {
  assertTestDatabaseConnection,
  connectToDatabase,
  dropDatabaseForTests,
  parseMongoDatabaseName,
  resolveDatabaseConfiguration,
} = require('../database')

test('parses MongoDB database names', () => {
  assert.equal(
    parseMongoDatabaseName('mongodb://example.test:27017/skillmap_test?retryWrites=true'),
    'skillmap_test',
  )
  assert.equal(
    parseMongoDatabaseName('mongodb+srv://example.test/skillmap-staging-test'),
    'skillmap-staging-test',
  )
  assert.throws(() => parseMongoDatabaseName('not a mongodb URI'), /MongoDB URI is invalid/)
  assert.throws(() => parseMongoDatabaseName('mongodb://example.test'), /must include a host and database name/)
})

test('test mode requires an explicit test URI and never falls back to MONGODB_URI', async () => {
  let connectionAttempts = 0
  const mongooseInstance = {
    connect() {
      connectionAttempts += 1
      return Promise.resolve()
    },
  }
  await assert.rejects(
    connectToDatabase({
      env: {
        SKILLMAP_DATABASE_MODE: 'test',
        MONGODB_URI: 'mongodb://production.example/skillmap',
      },
      mongooseInstance,
    }),
    /MONGODB_TEST_URI is required.*will not be used as a fallback/,
  )
  assert.equal(connectionAttempts, 0)
})

test('test mode accepts only an explicitly configured test-named database', () => {
  assert.deepEqual(
    resolveDatabaseConfiguration({
      SKILLMAP_DATABASE_MODE: 'test',
      MONGODB_TEST_URI: 'mongodb://127.0.0.1:27017/skillmap_test',
      MONGODB_URI: 'mongodb://production.example/skillmap',
    }),
    {
      mode: 'test',
      uri: 'mongodb://127.0.0.1:27017/skillmap_test',
      databaseName: 'skillmap_test',
    },
  )
  assert.throws(
    () => resolveDatabaseConfiguration({
      SKILLMAP_DATABASE_MODE: 'test',
      MONGODB_TEST_URI: 'mongodb://127.0.0.1:27017/skillmap',
      MONGODB_URI: 'mongodb://production.example/skillmap',
    }),
    /must target a database whose name clearly identifies it as a test database/,
  )
  assert.throws(
    () => resolveDatabaseConfiguration({
      SKILLMAP_DATABASE_MODE: 'production',
      MONGODB_URI: 'mongodb://localhost/skillmap',
    }),
    /must be either default or test/,
  )
})

test('default mode keeps using the existing MONGODB_URI configuration', () => {
  assert.deepEqual(
    resolveDatabaseConfiguration({
      MONGODB_URI: 'mongodb://127.0.0.1:27017/skillmap',
      MONGODB_TEST_URI: 'mongodb://127.0.0.1:27017/skillmap_test',
    }),
    {
      mode: 'default',
      uri: 'mongodb://127.0.0.1:27017/skillmap',
      databaseName: 'skillmap',
    },
  )
})

test('destructive database helper refuses non-test databases without calling drop', async () => {
  let dropCalled = false
  const connection = {
    readyState: 1,
    name: 'skillmap',
    dropDatabase() {
      dropCalled = true
    },
  }
  assert.throws(
    () => assertTestDatabaseConnection(connection, 'default'),
    /only on a connected, explicitly configured test database/,
  )
  await assert.rejects(
    dropDatabaseForTests(connection),
    /only on a connected, explicitly configured test database/,
  )
  assert.equal(dropCalled, false)
})

test('destructive database guard also requires a connected test-named database', () => {
  assert.throws(
    () => assertTestDatabaseConnection({ readyState: 0, name: 'skillmap_test' }, 'test'),
    /only on a connected, explicitly configured test database/,
  )
  assert.throws(
    () => assertTestDatabaseConnection({ readyState: 1, name: 'skillmap' }, 'test'),
    /only on a connected, explicitly configured test database/,
  )
})
