# Interval Timer

A workout interval timer for configuring and running structured training sessions made of repeating work/rest intervals and recovery breaks.

## Language

**Workout**:
A saved, named training plan consisting of an optional **Pre-workout** countdown and one or more **Blocks** separated by **Breaks**.
_Avoid_: Preset, routine, session

**Block**:
A repeating sequence of **Work** and **Rest** intervals for a fixed number of **Repetitions**, owned by a single **Workout** and optionally labeled. Editing a **Block** never affects other **Workouts**.
_Avoid_: Loop, stage, segment, preset

**Break**:
A recovery period between two **Blocks**, configured as either timed (counts down and advances automatically) or manual (waits until the user continues).
_Avoid_: Long rest, intermission, pause, transition

**Phase**:
The single active period currently running or waiting on screen: **Pre-workout**, **Get Ready**, **Work**, **Rest**, or **Break**.
_Avoid_: State, step, mode

**Pre-workout**:
An optional countdown before the first **Block** of a **Workout** begins.
_Avoid_: Warmup, prep time

**Get Ready**:
An optional countdown before the next **Block** begins when the user continues from a manual **Break** or skips a timed **Break**.
_Avoid_: Post-break prep, pre-block, lead-in

**Work**:
An active exercise interval within a **Repetition** of a **Block**.
_Avoid_: Exercise, active time

**Rest**:
A short recovery interval between **Repetitions** inside the same **Block**. There is no trailing **Rest** after the final **Repetition** of a **Block**.
_Avoid_: Break, pause, cooldown

**Repetition**:
One **Work** interval (followed by a **Rest** interval, except on the final repetition) inside a **Block**.
_Avoid_: Round, set, cycle
