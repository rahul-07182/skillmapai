const mongoose = require('mongoose')

const TEST_DATABASE_NAME_PATTERN = /(^|[-_])test($|[-_])/i
let activeDatabaseMode = 'default'

function parseMongoDatabaseName(uri) {
  let parsedUri
  try {
    parsedUri = new URL(uri)
  } catch {
    throw new Error('MongoDB URI is invalid.')
  }
  if (!['mongodb:', 'mongodb+srv:'].includes(parsedUri.protocol)) {
    throw new Error('MongoDB URI must use mongodb:// or mongodb+srv://.')
  }
  const databaseName = decodeURIComponent(parsedUri.pathname.replace(/^\/+/, '').split('/')[0] || '')
  if (!parsedUri.hostname || !databaseName) {
    throw new Error('MongoDB URI must include a host and database name.')
  }
  return databaseName
}

function resolveDatabaseConfiguration(env = process.env) {
  const mode = env.SKILLMAP_DATABASE_MODE?.trim().toLowerCase() || 'default'
  if (!['default', 'test'].includes(mode)) {
    throw new Error('SKILLMAP_DATABASE_MODE must be either default or test.')
  }

  const uri = mode === 'test' ? env.MONGODB_TEST_URI : env.MONGODB_URI
  if (!uri) {
    throw new Error(
      mode === 'test'
        ? 'MONGODB_TEST_URI is required when SKILLMAP_DATABASE_MODE=test; MONGODB_URI will not be used as a fallback.'
        : 'MONGODB_URI is not set. Add it to backend/.env before connecting.',
    )
  }

  const databaseName = parseMongoDatabaseName(uri)
  if (mode === 'test' && !TEST_DATABASE_NAME_PATTERN.test(databaseName)) {
    throw new Error('MONGODB_TEST_URI must target a database whose name clearly identifies it as a test database.')
  }

  return { mode, uri, databaseName }
}

function assertTestDatabaseConnection(connection, mode = activeDatabaseMode) {
  if (
    mode !== 'test' ||
    connection?.readyState !== 1 ||
    typeof connection.name !== 'string' ||
    !TEST_DATABASE_NAME_PATTERN.test(connection.name)
  ) {
    throw new Error('Destructive database operations are allowed only on a connected, explicitly configured test database.')
  }
}

async function dropDatabaseForTests(connection = mongoose.connection) {
  assertTestDatabaseConnection(connection)
  return connection.dropDatabase()
}

async function connectToDatabase({ env = process.env, mongooseInstance = mongoose } = {}) {
  const configuration = resolveDatabaseConfiguration(env)
  await mongooseInstance.connect(configuration.uri)
  activeDatabaseMode = configuration.mode
  return { mode: configuration.mode, databaseName: configuration.databaseName }
}


function isDatabaseConnected() {
  return mongoose.connection.readyState === 1
}

module.exports = {
  assertTestDatabaseConnection,
  connectToDatabase,
  dropDatabaseForTests,
  isDatabaseConnected,
  parseMongoDatabaseName,
  resolveDatabaseConfiguration,
}
