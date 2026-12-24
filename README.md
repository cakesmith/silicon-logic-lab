# Silicon Logic Lab

**[Open the interactive simulator](https://silicon-logic-lab-6170da.fandango7946.chatgpt.site)** · [Run locally](#run-locally) · [How it works](LAB.md)

What happens between flipping a bit and getting an answer? Define a chip in JavaScript, watch its signals change, or pause a Hack CPU and inspect the gates behind the next instruction. Everything runs in your browser.

[![Full adder with two connected half adders, live input switches, and a history of signal changes](docs/screenshots/silicon-full-adder.jpg)](https://silicon-logic-lab-6170da.fandango7946.chatgpt.site)

## Inside a full adder

The **Full adder** opens with `a = 1`, `b = 1` and `cin = 0`. The result is binary `10`. Toggle **a** off and watch the sum rise to 1 as the carry falls to 0.

Double-click the first **HalfAdder** to see how it computes those two outputs. Here’s its entire definition.

```js
{
  name: 'HalfAdder',
  in: ['a', 'b'],
  out: ['sum', 'carry'],
  arch: {
    sum: {Xor: ['a', 'b']},
    carry: {and: ['a', 'b']}
  }
}
```

Why the capital **X**? Open **Chip library** and look up `Xor`. It’s a project chip built from four NAND gates. Lowercase `xor` comes from the selected logic package.

**Try a longer carry.** Select **Ripple-carry adder** and press **Play**. Watch the carry move through eight bits as the circuit adds 1 to 255. Choose **Why 17 rounds?** to trace the changes, then **Settle** to get the same 256 in one pass.

## Pause a CPU before it writes to memory

Open **Run CPU**, select **Sum 1 through 100**, and click address **9** in **Program ROM** to set a breakpoint. Press **Run**.

![Hack CPU paused at address 9 before M=D+M, with D holding 100 and memory address 0 holding 0](docs/screenshots/silicon-hack-cpu.jpg)

The next instruction is `M=D+M`. Register `A` selects memory address 0, `D` holds 100, and `RAM[0]` holds 0. What will change on the next clock edge?

1. **Inspect next** opens a copy of the paused circuit so you can examine the ALU and registers.
2. In **Run CPU**, choose **Verify step** to execute the instruction and compare it with the detailed gate simulation. The CPU writes `100` in `RAM[0]`.
3. Click address **9** again to clear the breakpoint, then press **Run**. The final total is **5,050**.

You can also load your own `.hack` file. The CPU has separate program and data memory. The simulator does not yet include a screen or keyboard.

## Choose what to inspect

| Mode | What you can see |
| --- | --- |
| **Trace** | Which inputs and gates an output depends on. This follows the original Silicon algorithm most closely. |
| **Propagate** | How signals change round by round. All gates read the values from the start of the round. |
| **Settle** | The final result in one pass for circuits without clocks or feedback. Other circuits keep the detailed checks. |
| **Run CPU** | Instructions, registers and memory writes. The runner evaluates the compiled binary gates and skips intermediate frames. |

The lab supports `basic` and nine-valued `std_logic_1164`. Clocked chips share one clock. Propagation rounds are simulation steps, independent of clock cycles and physical gate delays. FPGA synthesis is still unfinished.

## Run locally

Use **Node.js 22 or newer**. No package installation or local server is required.

```sh
npm test
npm run build
```

Open `dist/index.html` in a browser. Rebuild after editing the source. The lab saves chip definitions in browser storage. Use **Export** to move a project between browsers.

Run `node bench/cpu.js` to measure adder and CPU throughput without browser rendering.

## Where Silicon started

This lab extends [Nick LaRosa’s original Silicon](https://github.com/cakesmith/silicon/tree/de723a6e37af228488bb367788818d6c2753dccd). Open **Guide** and select **Original core** to compare the two implementations using the original NOR circuit.

[Original API](https://github.com/cakesmith/silicon/blob/de723a6e37af228488bb367788818d6c2753dccd/README.md) · [Original tests](test/silicon_spec.js) · [Lab tests](test/) · [Implementation notes](LAB.md)
