'use strict'

const UNAVAILABLE =
  'IBM Db2 is not available on Dopame OS: its client library needs libcrypt.so.1 and libxml2.so.2, ' +
  'which the system does not ship'

const open = (connection, callback) => {
  const error = new Error(UNAVAILABLE)
  if (typeof callback === 'function') return void callback(error)
  return Promise.reject(error)
}

const openSync = () => {
  throw new Error(UNAVAILABLE)
}

module.exports = { open, openSync }
