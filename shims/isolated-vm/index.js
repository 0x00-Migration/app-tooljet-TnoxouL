'use strict'
const vm = require('node:vm')

const clone = (value) => {
  try {
    return structuredClone(value)
  } catch (error) {
    throw new Error(`value could not be cloned: ${error.message}`)
  }
}

class Callback {
  constructor(fn) {
    this.fn = fn
  }
}

class ExternalCopy {
  constructor(value) {
    this.value = clone(value)
  }
  copyInto() {
    return this.value
  }
}

class Reference {
  constructor(value) {
    this.value = value
  }
  derefInto() {
    return this.value
  }
}

const unwrap = (value) => (value instanceof Callback ? (...args) => value.fn(...args) : value instanceof Reference ? value.value : value)

class Context {
  constructor() {
    this.sandbox = vm.createContext({})
    this.global = {
      setSync: (key, value) => {
        this.sandbox[key] = unwrap(value)
      },
      getSync: (key) => this.sandbox[key],
      derefInto: () => this.sandbox,
    }
  }
  release() {}
}

class Script {
  constructor(source) {
    this.script = new vm.Script(source)
  }
  runSync(context, options = {}) {
    const result = this.script.runInContext(context.sandbox, options.timeout ? { timeout: options.timeout } : undefined)
    return options.copy ? clone(result) : result
  }
  release() {}
}

class Isolate {
  createContextSync() {
    return new Context()
  }
  compileScriptSync(source) {
    return new Script(source)
  }
  dispose() {}
}

module.exports = { Isolate, Context, Script, Reference, ExternalCopy, Callback }
module.exports.ivm = module.exports
