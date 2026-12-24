'use strict';
// Chip packages

const packs = {};
packs['basic'] = (function () {
  var basic = {};

  basic.chips = {};

  basic.chips.not = {
    name: 'not',
    in  : 'a',
    out : 'out',
    sim : function (a) {
      return ~a;
    },
    vhdl: 'out <= not a'
  };

  basic.chips.and = {
    name: 'and',
    in  : ['a', 'b'],
    out : 'out',
    sim : function (a, b) {
      return a & b;
    },
    vhdl: 'out <= a and b'
  };

  basic.chips.or = {
    name: 'or',
    in  : ['a', 'b'],
    out : 'out',
    sim : function (a, b) {
      return a | b;
    },
    vhdl: 'out <= a or b'
  };

  basic.chips.xor = {name:'xor',in:['a','b'],out:'out',sim:(a,b)=>a^b};

  basic.chips.nand = {
    name: 'nand', in: ['a', 'b'], out: 'out',
    sim: (a,b) => ~(a & b)
  };

  basic.chips.nor = {
    name: 'nor',
    in  : ['a', 'b'],
    out : 'out',
    arch: {
      x  : {or: ['a', 'b']},
      out: {not: 'x'}
    }
  };

  return basic;
}());
packs['std_logic_1164'] = (function () {

  var std_logic = {};

  // IEEE multi-valued logic system as described in
  // https://standards.ieee.org/downloads/1076/1076.2-1996/std_logic_1164-body.vhdl

  // from: https://en.wikipedia.org/wiki/IEEE_1164
  // Character           Value
  //    'U'         Uninitialized
  //    'X'         Strong Drive, Unknown Logic Value
  //    '0'         Strong Drive, Logic Zero
  //    '1'         Strong Drive, Logic One
  //    'Z'         High Impedance
  //    'W'         Weak Drive, Unknown Logic Value
  //    'L'         Weak Drive, Logic Zero
  //    'H'         Weak Drive, Logic One
  //    '-'         Don't Care


  var indexOf = {
    'U': 0,
    'X': 1,
    '0': 2,
    '1': 3,
    'Z': 4,
    'W': 5,
    'L': 6,
    'H': 7,
    '-': 8
  };

  var resolutionTable = {
    'U': ['U', 'U', 'U', 'U', 'U', 'U', 'U', 'U', 'U'],
    'X': ['U', 'X', 'X', 'X', 'X', 'X', 'X', 'X', 'X'],
    '0': ['U', 'X', '0', 'X', '0', '0', '0', '0', 'X'],
    '1': ['U', 'X', 'X', '1', '1', '1', '1', '1', 'X'],
    'Z': ['U', 'X', '0', '1', 'Z', 'W', 'L', 'H', 'X'],
    'W': ['U', 'X', '0', '1', 'W', 'W', 'W', 'W', 'X'],
    'L': ['U', 'X', '0', '1', 'L', 'W', 'L', 'W', 'X'],
    'H': ['U', 'X', '0', '1', 'H', 'W', 'W', 'H', 'X'],
    '-': ['U', 'X', 'X', 'X', 'X', 'X', 'X', 'X', 'X']
  };

  var andTable = {
    'U': ['U', 'U', '0', 'U', 'U', 'U', '0', 'U', 'U'],
    'X': ['U', 'X', '0', 'X', 'X', 'X', '0', 'X', 'X'],
    '0': ['0', '0', '0', '0', '0', '0', '0', '0', '0'],
    '1': ['U', 'X', '0', '1', 'X', 'X', '0', '1', 'X'],
    'Z': ['U', 'X', '0', 'X', 'X', 'X', '0', 'X', 'X'],
    'W': ['U', 'X', '0', 'X', 'X', 'X', '0', 'X', 'X'],
    'L': ['0', '0', '0', '0', '0', '0', '0', '0', '0'],
    'H': ['U', 'X', '0', '1', 'X', 'X', '0', '1', 'X'],
    '-': ['U', 'X', '0', 'X', 'X', 'X', '0', 'X', 'X']
  };

  var orTable = {
    'U': ['U', 'U', 'U', '1', 'U', 'U', 'U', '1', 'U'],
    'X': ['U', 'X', 'X', '1', 'X', 'X', 'X', '1', 'X'],
    '0': ['U', 'X', '0', '1', 'X', 'X', '0', '1', 'X'],
    '1': ['1', '1', '1', '1', '1', '1', '1', '1', '1'],
    'Z': ['U', 'X', 'X', '1', 'X', 'X', 'X', '1', 'X'],
    'W': ['U', 'X', 'X', '1', 'X', 'X', 'X', '1', 'X'],
    'L': ['U', 'X', '0', '1', 'X', 'X', '0', '1', 'X'],
    'H': ['1', '1', '1', '1', '1', '1', '1', '1', '1'],
    '-': ['U', 'X', 'X', '1', 'X', 'X', 'X', '1', 'X']
  };

  var xorTable = {
    'U': ['U', 'U', 'U', 'U', 'U', 'U', 'U', 'U', 'U'],
    'X': ['U', 'X', 'X', 'X', 'X', 'X', 'X', 'X', 'X'],
    '0': ['U', 'X', '0', '1', 'X', 'X', '0', '1', 'X'],
    '1': ['U', 'X', '1', '0', 'X', 'X', '1', '0', 'X'],
    'Z': ['U', 'X', 'X', 'X', 'X', 'X', 'X', 'X', 'X'],
    'W': ['U', 'X', 'X', 'X', 'X', 'X', 'X', 'X', 'X'],
    'L': ['U', 'X', '0', '1', 'X', 'X', '0', '1', 'X'],
    'H': ['U', 'X', '1', '0', 'X', 'X', '1', '0', 'X'],
    '-': ['U', 'X', 'X', 'X', 'X', 'X', 'X', 'X', 'X']
  };

  var notTable = ['U', 'X', '1', '0', 'X', 'X', '1', '0', 'X'];

  std_logic.before = function () {

    var args = Array.prototype.slice.apply(arguments);

    args = args.map(function (arg) {
      if (arg === 0) {
        return '0';
      } else if (arg === 1) {
        return '1';
      }
      return arg;
    });

    args.forEach(function (x) {
      if (Object.keys(indexOf).indexOf(x) === -1) {
        throw new Error(x + ' must be one of the types: ' + Object.keys(indexOf) + '.');
      }
    });

    return args;
  };

  std_logic.after = function (out) {
    if (out === '0') {
      return 0;
    } else if (out === '1') {
      return 1;
    }
    return out;
  };

  var chips = std_logic.chips = {};

  chips.resolved = {
    name: 'resolved',
    in  : 's',
    out : 'result',
    sim : function (s) {
      var r = s;
      if (Array.isArray(s)) {
        r = s[0];
        if (s.length > 1) {
          s.slice(1).forEach(function (v) {
            r = resolutionTable[v][indexOf[r]];
          });
        }
      }
      return r;
    }
  };

  chips.and = {
    name: 'and',
    in  : ['l', 'r'],
    out : 'out',
    sim : function (l, r) {
      return andTable[l][indexOf[r]];
    }
  };

  chips.nand = {
    name: 'nand',
    in: ['l', 'r'],
    out: 'out',
    arch: {
      out: {not: {and: ['l', 'r']}}
    }
  };

  chips.or = {
    name: 'or',
    in: ['l', 'r'],
    out: 'out',
    sim: function(l, r) {
      return orTable[l][indexOf[r]];
    }
  };

  chips.nor = {
    name: 'nor',
    in: ['l', 'r'],
    out: 'out',
    arch: {
      out: {not: {or: ['l', 'r']}}
    }
  };

  chips.xor = {
    name: 'xor',
    in: ['l', 'r'],
    out: 'out',
    sim: function(l, r) {
      return xorTable[l][indexOf[r]];
    }
  };

  chips.xnor = {
    name: 'xnor',
    in: ['l', 'r'],
    out: 'out',
    arch: {
      out: {not: {xor: ['l', 'r']}}
    }
  };

  chips.not = {
    name: 'not',
    in: 'l',
    out: 'out',
    sim: function(l) {
      return notTable[indexOf[l]];
    }
  };

  return std_logic;
}());


for(const pack of Object.values(packs)) {
  pack.chips.buf = {name:'buf',in:'a',out:'out',sim:a=>a};
  pack.chips.mux = {
    name:'mux',in:['a','b','sel'],out:'out',
    arch:{
      inv:{not:'sel'}, first:{and:['a','inv']},
      second:{and:['b','sel']}, out:{or:['first','second']}
    }
  };
  pack.chips.dff={name:'dff',in:'d',out:'q',edge:'rising'};
}
module.exports = packs;
