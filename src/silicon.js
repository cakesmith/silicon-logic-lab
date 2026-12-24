'use strict';

const packs = require('./packs');
const {normalize,compile} = require('./compiler');
const instance = require('./simulator');

class Silicon {
  constructor(pack='basic') {
    this.pack = packs;
    this.use(pack);
  }
  use(name) {
    const pack = this.pack[name];
    if (!pack?.chips) throw Error('Package ' + name + ' is not defined.');
    this.library = Object.create(null);
    this.defaults = new Map();
    this.using = name;
    this.before = pack.before || ((...args)=>args);
    this.after = pack.after || (out=>out);
    for (const chip of Object.values(pack.chips)) this.add(chip);
    return this;
  }
  add(definition) {
    const model = normalize(definition);
    const name = model.name;
    model.simulate = () => this.simulate(name);
    model.synthesize = () => this.synthesize(name);
    model.reset = value => this.reset(name,value);
    model.instantiate = () => this.instantiate(name);
    Object.freeze(model.in);
    Object.freeze(model.out);
    this.defaults.clear();
    this.library[name] = Object.freeze(model);
    return model;
  }
  compile(name) { return compile(this.library,name,this.using); }
  instantiate(name) { return instance(this.compile(name),this.pack[this.using]); }
  reset(name,value) { this.defaults.get(name)?.reset(value); }
  simulate(name) {
    const model = this.library[name];
    if (!model) this.compile(name);
    const pack = this.pack[this.using];
    if (!this.defaults.has(name)) {
      this.defaults.set(name, model.sim ? {reset(){}} : this.instantiate(name));
    }
    const runtime = this.defaults.get(name);
    const fn = (...args) => {
      const first = args[0];
      let ordered = Array.isArray(first) ? first : args;
      if (first && !Array.isArray(first) && typeof first === 'object') ordered = model.in.map(k=>first[k]);
      if (model.sim) {
        const values = pack.before ? pack.before(...ordered) : ordered;
        const result = name==='resolved' ? model.sim(values) : model.sim(...values);
        return pack.after ? pack.after(result) : result;
      }
      const input = Object.fromEntries(model.in.map((k,i)=>[k,ordered[i]]));
      const {result,error} = runtime.run(input);
      if (error) throw Error(error);
      return result;
    };
    fn.reset = value => runtime.reset(value);
    return fn;
  }
  synthesize() { /* Reserved for a future hardware backend. */ }
}
const api = new Silicon();
api.Silicon = Silicon;
module.exports = api;
