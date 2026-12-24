# Silicon Logic Lab

## Architecture

- src/packs.js retains the bitwise primitive functions and the original nine-state tables. NAND is an additional primitive in basic. The lab maps high to −1 in basic and to 1 in std_logic_1164.
- src/compiler.js normalizes nested expressions and builds a read-only graph with instance-specific wire names. Source definitions are left intact. Structural subchips can have multiple named outputs.
- src/simulator.js owns per-instance state. Trace follows dependency order with an active stack, caches fan-out and allows the original one retry. Propagate does simultaneous reads and writes in discrete rounds. A repeated vector indicates oscillation. Neither algorithm is a timing model. Only a successful evaluation changes stored state.
- src/silicon.js exports the familiar singleton plus Silicon for isolated libraries. chip.simulate() uses a shared default instance for compatibility. chip.instantiate() creates independent state. Its run(inputs, mode) returns frames, result and any stabilization error. The UI creates a new library and recompiles the source when switching packages.
- lab/source.js parses a restricted object syntax. Library callers can still register trusted JavaScript primitives. The browser editor accepts data only. lab/app.js replays compilation as a dependency-ordered walkthrough of the normalized graph and simulation as actual evaluation frames. lab/view.js renders those states.
- The lab supports one shared clock. The CPU workbench loads Hack machine code. Hardware generation remains future work. A hardware backend will need a defined synthesizable subset. Arbitrary simulation functions have no automatic hardware equivalent.

## Shared clock and dual DFFs

A data-only expression such as `q: {dff: 'd'}` instantiates a rising-edge
flip-flop on the default clock. Compilation cuts combinational traversal at
each flip-flop. Clocked subchips inherit that clock. The lab currently supports
one clock. There is no frequency, skew, delay or metastability model.

Use `chip.instantiate()`, then `run(inputs, mode)` to settle without a clock.
Call `edge(inputs, mode)` to toggle the clock. Each rising edge first settles,
samples every D from a single snapshot, commits the new Q vector, then settles
again. A failed post-edge settlement rolls the runtime back. Replay is read-only.
Reset starts low and accepts a per-instance seed map, used by the swap and
divider demos. Basic defaults to zero and std_logic_1164 defaults to U.

The runtime executes an edge-sampling primitive and a ten-NAND realization
in parallel. Choose the output driver with `implementation('gates')` or
`implementation('primitive')`. The two latch stages operate on opposite
clock levels with ideal non-overlap. The internal drawing shows settled states
at simulation frames, not NAND propagation delays or an FPGA timing prediction.

## Buses, registers and arithmetic

Declare an input with `'x[16]'` and reference the full word with `'x'` or its
least significant bit with `'x[0]'`. Port widths range from 1 to 32. Unmarked
ports are scalar. Internal widths are inferred across connected cells.
Decimal, lowercase `0x` hex, `0b` binary and exact-width logic strings are
accepted. In a logic string, the most significant bit is on the left.
Use uppercase X for unknown bits. Numeric outputs are unsigned and the
display also shows the two's complement interpretation.

The compiler expands bus operations into the scalar graph. Both evaluators
and both logic packages use that graph. The adder ripples carries from bit 0
and discards overflow. The register loads through a mux on each DFF input.
The accumulator instantiates Register16, connecting its output to the adder.
A structural chip can export multiple bus and scalar ports. The interactive limit is 2,048 expanded cells.

Open Hack ALU and select x − y to try 7 − 12. The 16-bit result is 0xFFFB,
with ng high and zr low. Change x to 12 and zr goes high. The operation
selector writes the six input pins. The controls can also be set individually.
Select a block and inspect one bit to see the gates driving it. In a register,
Back to bit exits the NAND view and Back to circuit returns to the full word.

## Chip library and project files

The starter project contains one editable definition per demo. HalfAdder
resolves Xor from the project. Accumulator does the same with Register16.
Opening a circuit selects the top chip, its preferred logic package and its
starting inputs. Each compilation uses a fresh Silicon instance with the
selected package and reachable project definitions. The final chip of a
source array is exported. Earlier chips are local helpers. Use unique
identifiers for helpers that appear together in a compiled circuit.
Project names are case sensitive. Package names and compiler bus operations
are reserved to avoid ambiguous definitions.

Choose Chip library or Go to definition. Project chips show their source,
direct dependencies, callers and, where practical, a binary truth table
computed from the live design. Small acyclic combinational circuits with up
to three scalar inputs and 64 primitives qualify. Package chips expose their
actual source and truth tables. Bus operations show compiler equations.
Browsing pauses playback while keeping the current circuit state.

Compile in Source or Save chip in the library to validate the project and
persist changes in browser storage. A change that fails compilation in a
dependent circuit is rejected. Rebuilding a live circuit resets its runtime.
Changing a chip's name in Source creates a separate chip on compile.
Export saves a versioned JSON file of definitions and preferred packages.
Import validates the file before asking to replace the local workspace.
Simulation history, pin values and uncompiled drafts are session data.

## Hierarchy and settlement

FullAdder demonstrates named architectures and typed references to two
instances of HalfAdder. The architecture field is the saved default. The
selector previews another architecture. Compare exhausts binary combinations
for up to six scalar inputs and otherwise compares the current inputs.
A quoted connection is compiled as a buffer, contributing one Propagate
level. Instance views read the original frame through a port mapping.
Use Escape to return. Watches persist across levels in the current build.

Settle sorts acyclic combinational gates once, then evaluates each once
with the active package. It omits intermediate glitches and delays. A
clocked circuit or feedback loop still uses the existing evaluator with
compact frame selection. Propagate preserves all the original rounds.
Why rounds follows a chain of observed changes. Multiple chains may exist.

## Running machine code

Run CPU specializes the current basic HackCPU graph into a statically
ordered binary transition function. Q values are independent inputs to that
function. A, D and PC update together after sampling RAM writes using the
old A address. The runner uses 15 address bits and separate ROM and RAM
arrays, with no screen or keyboard. It stops at the end of a short ROM.
Verify step compares the computed next state and memory signals with one
detailed rising edge. Inspect next copies the next instruction, register
contents and memory input to the lab. The paused machine retains its state.

Run node bench/cpu.js for five headless throughput trials. The adder alternates
0 + 1 and 255 + 1. The CPU executes a four-instruction counter loop. Timed
runs exclude compilation and browser painting. The reference uses two edges
with propagation and gate history. The specialized program runner samples
once per instruction with no intermediate frames. The performance figures
are specific to the machine and workload.
