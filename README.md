# Silicon Logic Lab

**[Try Silicon Logic Lab in your browser](https://silicon-logic-lab-6170da.fandango7946.chatgpt.site)** — Toggle an input on the full adder and watch the sum and carry change.

Define logic chips in JavaScript objects, connect them into circuits and inspect each calculation in the browser. Start with a single gate or run a Hack machine-code program, pause it and examine the gates that compute the next instruction.

This project extends [Nick LaRosa’s original Silicon](https://github.com/cakesmith/silicon/tree/de723a6e37af228488bb367788818d6c2753dccd). Open **Guide** and select **Original core** to see which code survived, which functions changed and how the original NOR circuit works.

## Run locally

Use Node.js 22 or newer. No dependency installation or application server is required.

```sh
npm test
npm run build
```

Open **dist/index.html** in your browser. Run the build again after changing the source. The lab saves edited chips in browser storage. Use **Export** to keep a copy of your project or move it to another browser.

## Try three circuits

1. **Full adder** — Enter either HalfAdder to see its connections. Open **Chip library** to find the project’s Xor definition and compare it with the package’s lowercase xor.
2. **Ripple-carry adder** — Try 255 + 1. Choose **Propagate** and inspect the rounds as the carry moves through the circuit. Choose **Settle** to calculate the final value in one pass.
3. **Run CPU** — Load **Sum 1 through 100** and run it. RAM[0] should contain 5,050. Use **Verify step** to compare one fast instruction with the detailed gate simulation, or **Inspect next** to examine a copy of the paused state.

## How the lab runs a circuit

| Mode | What it does |
| --- | --- |
| Trace | Starts at an output and evaluates the signals it needs. This is closest to the original Silicon algorithm. |
| Propagate | Reads all gate inputs at the start of a round, then updates all gate outputs together. |
| Settle | Evaluates gates in dependency order. Clocked circuits and feedback loops keep the detailed checks. |
| Run CPU | Uses the compiled HackCPU gates with binary logic, updates registers together and skips intermediate frames. |

The lab supports the original basic and std_logic_1164 packages. One shared clock drives the registers. The CPU uses separate program and data memory. Screen and keyboard devices, physical timing and FPGA synthesis are outside the current implementation.

## Code and tests

- [Implementation notes](LAB.md) explain the compiler, simulator, chip library and CPU.
- [Original tests](test/silicon_spec.js) run alongside the [lab tests](test/).
- [Original README](https://github.com/cakesmith/silicon/blob/de723a6e37af228488bb367788818d6c2753dccd/README.md) documents the earlier JavaScript API.

Run `node bench/cpu.js` to measure adder and CPU throughput without browser rendering.
