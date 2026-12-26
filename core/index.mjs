#!/usr/bin/env node
import {cli} from './local.mjs'
cli(process.argv.slice(2)).catch(error=>{
  console.error('telemono:',error.code||error.message)
  process.exitCode=1
})
