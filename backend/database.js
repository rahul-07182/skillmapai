const mongoose = require('mongoose')

async function connectToDatabase() {
  const { MONGODB_URI } = process.env

  if (!MONGODB_URI) {
    throw new Error('MONGODB_URI is not set. Add it to backend/.env before connecting.')
  }

  await mongoose.connect(MONGODB_URI)
}

function isDatabaseConnected() {
  return mongoose.connection.readyState === 1
}

module.exports = { connectToDatabase, isDatabaseConnected }
