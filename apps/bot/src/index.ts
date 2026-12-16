import { main } from './main.js'

const code = await main(process.env)
if (code !== 0) process.exitCode = code
