'use strict';

const controls=['zx','nx','zy','ny','f','no'];
const operations=[
  ['000010','x + y'],['010011','x − y'],['000111','y − x'],
  ['000000','x AND y'],['010101','x OR y'],
  ['011111','x + 1'],['110111','y + 1'],['001110','x − 1'],['110010','y − 1'],
  ['001100','x'],['110000','y'],['001101','NOT x'],['110001','NOT y'],
  ['001111','−x'],['110011','−y'],['101010','0'],['111111','1'],['111010','−1']
];
const examples=[
 {title:'16-bit bus',input:[165],mode:'propagate',hint:'Toggle individual bits or enter 0x8001. Compare the inverted word with the original high and low bits.',src:`{
  name: 'BusProbe',
  in: 'x[16]',
  out: ['inv[16]', 'msb', 'lsb'],
  arch: {
    inv: {not: 'x'},
    msb: {buf: 'x[15]'},
    lsb: {buf: 'x[0]'}
  }
}`},
 {title:'16-bit register',input:[42,1],mode:'propagate',hint:'Press Cycle to store 42. Turn load off, change data, then cycle again. Inspect a bit to follow the feedback from Q through the multiplexer.',src:`{
  name: 'Register16',
  in: ['data[16]', 'load'],
  out: 'q[16]',
  arch: {
    next: {
      mux: ['q', 'data', 'load']
    },
    q: {dff: 'next'}
  }
}`},
 {title:'Ripple-carry adder',input:[255,1],mode:'propagate',hint:'Play 255 + 1 and watch the carry move toward bit 8. Select a bit to see the gates that compute its sum and carry.',src:`{
  name: 'Add16',
  in: ['x[16]', 'y[16]'],
  out: 'sum[16]',
  arch: {
    sum: {add: ['x', 'y']}
  }
}`},
 {title:'Hack ALU',input:[7,12,0,0,0,0,1,0],mode:'propagate',hint:'Choose x − y for a negative result. Make the inputs equal and check zr. Select the adder to see how each bit gets its carry.',src:`{
  name: 'HackALU',
  in: [
    'x[16]', 'y[16]',
    'zx', 'nx', 'zy', 'ny',
    'f', 'no'
  ],
  out: ['out[16]', 'zr', 'ng'],
  arch: {
    x0: {clear: ['x', 'zx']},
    a:  {flip: ['x0', 'nx']},
    y0: {clear: ['y', 'zy']},
    b:  {flip: ['y0', 'ny']},

    sum: {add: ['a', 'b']},
    both: {and: ['a', 'b']},
    raw: {
      mux: ['both', 'sum', 'f']
    },
    out: {flip: ['raw', 'no']},

    zr: {isZero: 'out'},
    ng: {buf: 'out[15]'}
  }
}`},
];
// Compose the same editable Register16 from the storage lesson.
examples.push({title:'Accumulator',input:[3,1],seed:{total:0},mode:'propagate',hint:'Press Cycle three times to add 3, 6, then 9. Lower load to hold. Try a negative increment or inspect one bit of total to see its multiplexer and DFF.',src:`{
  name: 'Accumulator',
  in: ['delta[16]', 'load'],
  out: 'total[16]',
  arch: {
    sum: {add: ['total','delta']},
    total: {
      Register16: ['sum','load']
    }
  }
}`});
module.exports={examples,controls,operations};
