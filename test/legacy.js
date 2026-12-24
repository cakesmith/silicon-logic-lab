// Run the original Jasmine specs in their declared order with no npm dependencies.
const assert = require('node:assert/strict');
let setup=[], count=0, checks=0;
global.describe = (title,fn)=>{ const size=setup.length; fn(); setup.length=size; };
global.beforeEach = fn=>setup.push(fn);
global.it = (title,fn)=>{ setup.forEach(f=>f()); fn(); count++; };
global.expect = actual=>{
  checks++;
  return {
    toBeDefined(){assert.notEqual(actual,undefined);},
    toEqual(b){assert.deepStrictEqual(actual,b);},
    toBe(b){assert.strictEqual(actual,b);}
  };
};
require('./silicon_spec');
console.log(count+' legacy specs, '+checks+' expectations passed');
