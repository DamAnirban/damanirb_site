---
title: "Which VLSI job role should you choose? Design vs Verification vs Physical Design vs DFT"
description: Lesson 2 of Getting into VLSI. What RTL design, verification, physical design, emulation and DFT engineers actually do, and how to choose between them.
date: 2026-12-11
type: video
youtubeId: Wuj3BSEKn3I
pdf: /pdfs/which-vlsi-role.pdf
cover: ../../assets/images/youtube/which-vlsi-role.jpg
track: getting-into-vlsi
lesson: 2
tags: [vlsi, career, roles]
---

All five roles work on the same chip, but each one asks a different question. Choose by the problems you want to solve, not by a job title.

## One question per role

| Role | Core question |
| --- | --- |
| RTL / Design | What hardware should exist? |
| Verification | How do we prove it behaves correctly? |
| Physical Design | How do we turn logic into a manufacturable layout? |
| Emulation | How do we run big hardware models fast enough to explore the system? |
| DFT | How will we test the manufactured chip for defects? |

Among the India openings I looked at, verification had the most listings, roughly twice as many as design or physical design. Treat that as a direction, not a rule: hiring varies by company, experience level and market.

## What each role looks like

- **RTL / Design**: microarchitecture, RTL coding, lint, synthesis awareness and design reviews. Small RTL changes can have large effects downstream, so you think about corner cases, timing, area and power.
- **Design Verification**: testbench architecture, tests, assertions, coverage, regressions and failure debug, using SystemVerilog and UVM. A passing test is not proof that everything is correct, and good DV needs design understanding, not just test writing.
- **Physical Design**: floorplanning, placement, clock-tree synthesis, routing, timing closure and sign-off. STA and TCL scripting are core skills, and tool runtime and constraint issues are part of the job.
- **Emulation and System Validation**: running large designs in hardware-assisted environments before silicon exists. Model bring-up, compile and debug flows, transactors and system-level debug, with C/C++/Python and an understanding of SoC integration.
- **DFT**: making the chip observable and controllable enough to test after manufacturing. Scan insertion, ATPG, test coverage, MBIST and boundary scan.

## Find your fit

Which question energizes you?

- "How should this hardware behave?" → RTL / Design
- "How can I prove this won't break?" → Verification
- "Why is timing failing, and how do I close it?" → Physical Design
- "How do I get this whole SoC running and debug it?" → Emulation
- "How will we catch defects in manufactured silicon?" → DFT

## Explore before you commit

1. **Try the work.** Build a small RTL block, write a testbench, read a timing report, explore scan concepts.
2. **Study job descriptions.** Look for the tools, deliverables and ownership that repeat, not just the title.
3. **Talk to engineers.** Ask what they did last week, what they debug most and how success is measured.
4. **Choose a first specialization.** Go deep enough to become useful. You can move into adjacent areas later.

The best VLSI role is the one whose problems you want to solve again and again.
