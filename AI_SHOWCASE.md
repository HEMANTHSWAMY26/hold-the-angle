# How AI and JetBrains tools helped build Hold the Angle

Hold the Angle is a 45-second booth game about aiming early and not shooting the wrong target. It was made by one person, using IntelliJ IDEA, Junie and two other AI tools.

[Play it](https://hemanthswamy26.github.io/hold-the-angle/) · [Watch the video](https://youtu.be/PUaSUCi9u7A)

## Who did what

| Tool | Job |
|---|---|
| IntelliJ IDEA 2025.2.2 | Inspected the whole project for code problems |
| Junie (Junie Lite model) | Added the on-screen callouts |
| Claude | Rules, tests, review, fixes, and the written tasks for the other AI tools |
| Google Antigravity | First version of the screens |

The person making the game chose the direction, played it and approved it.

## Step 1: IntelliJ IDEA found what the tests could not

The tests were already passing, but they only check the rules. They can't show that code is repeated. IntelliJ IDEA's inspection of the whole project found three things:

- the same score-row code in two places
- the crosshair drawn by two copies of the same code
- a variable that wasn't needed

All three were fixed, and a second inspection showed only spelling notes.

## Step 2: Junie made the game easier to follow

**The problem:** when a drone escaped, the streak went back to zero without a word. When a player correctly spared a courier, nothing happened at all. A first-time player, or someone watching in the queue, could not tell why the score changed.

**The task for Junie** named the two functions to change, the exact words and colours, and the limits:

> Edit only game.js. Do not change scoring, logic.js or style.css. Keep it under 40 changed lines and follow the existing code style. [...] Then run node --test and tell me what you changed. Do not commit.

**The result:** in under two minutes, Junie read the code, added 13 lines to one file, and ran the six tests. All of them passed. The game now shows:

- **STREAK LOST** or **ESCAPED** when a drone gets away
- **GOOD HOLD** when a courier is spared
- **×2 STREAK** when the multiplier goes up

It reused the game's own text, sound and particle functions, and it respects the reduced-motion setting.

![The new callouts in the game](screenshots/play.png)

## Step 3: checking the result by looking at it

Every test passed, but screenshots showed a problem the tests could not see: on a computer screen, the new words covered the gate letters. Moving the text up by 20 pixels fixed it. The game was then checked again at computer and phone sizes.

## Lessons

- **Small, clear tasks work best.** Naming the functions and the limits gave a change that was easy to read in full.
- **Keep the rules apart from the drawing.** The scoring is in its own file with its own tests, so an AI tool can change the screens without quietly changing the scores.
- **Passing tests are not enough for a game.** Someone still has to look at it and play it.
- **Different tools catch different things.** The inspection found repeated code, Junie added the missing feedback, and screenshots found the overlap.

You can see Junie's change in [this commit](https://github.com/HEMANTHSWAMY26/hold-the-angle/commit/6566472dfef9ae6aa3001c6bda55f5e64fcd9032). It also includes the small text move from step 3.
