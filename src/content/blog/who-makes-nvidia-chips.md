---
title: "VLSI industry explained: why NVIDIA doesn't make its own chips"
description: Lesson 4 of Getting into VLSI. Who designs chips, who builds them and who gets paid, from fabless companies and foundries to tape-out, chip costs and India's place.
date: 2026-12-25
type: video
youtubeId: 56U_SQimK5M
pdf: /pdfs/who-makes-nvidia-chips.pdf
cover: ../../assets/images/youtube/who-makes-nvidia-chips.jpg
track: getting-into-vlsi
lesson: 4
tags: [vlsi, semiconductor-industry, foundry]
---

NVIDIA is one of the most valuable companies in the world, yet it doesn't own a chip factory. It designs the chips, and foundries, mainly TSMC in Taiwan, make the silicon. This lesson covers how that split works and who earns what along the way.

## A chip is born twice

- **Design is writing the recipe.** Engineers and software produce a complete description of the chip.
- **Manufacturing is cooking it.** A factory, called a fab, turns that description into silicon. Wafers take around 12 weeks to go through, and a modern fab costs around $20 billion to build.

Few companies can afford both, so the industry split in two.

## Three kinds of chip companies

| Type | What it does | Examples |
| --- | --- | --- |
| Fabless | Designs only, like a fashion brand | NVIDIA, Qualcomm, AMD |
| Foundry | Makes chips for others, like a print shop | TSMC, GlobalFoundries |
| IDM | Designs and makes, like growing and cooking your own food | Intel, Samsung, TI |

IDM stands for integrated device manufacturer. The boxes aren't rigid: Samsung and Intel also manufacture for other companies.

Each type carries a different risk:

- **Fabless:** the product may not sell.
- **Foundry:** the factory may sit idle, and a fab costs money even when orders disappear.
- **IDM:** both can go wrong, but it controls the whole process.

## How designers and factories talk

1. **The foundry sends a PDK** (process design kit). This is the factory's rulebook: the rules, dimensions and device data the design must respect.
2. **The designer builds the chip** within those rules.
3. **The designer sends back a GDS file,** the final layout blueprint.

Handing over that final blueprint is called **tape-out**, and it's a big milestone for any design team. NDAs protect both sides' secrets.

## One chip, a world of companies

No single company makes a chip alone. Each link in the chain earns money differently:

| Link | Examples | How it earns |
| --- | --- | --- |
| Design software (EDA) | Synopsys, Cadence | Software licences |
| IP blocks | Arm | Licence fees and royalties |
| Chip designers | NVIDIA, Qualcomm | Selling chips |
| Foundries | TSMC | Charging per wafer |
| Packaging and test | ASE, Amkor | Charging for assembly and test |
| Device makers | Samsung, Xiaomi, HP, Dell | Selling phones, laptops and servers |

Gross margin is the share of revenue left after the direct cost of the product. It's roughly 71% for NVIDIA, 60% for TSMC and 35% for Intel. That isn't profit: R&D and other costs still come out of it.

## Why the first chip costs $50 million and the next one $5

Most of the cost comes before the first chip is sold, so volume changes everything. An illustrative example:

| Chips made | Cost per chip | Total cost |
| --- | --- | --- |
| 10,000 | About $5,000 | About $50 million |
| 1 million | About $55 | About $55 million |
| 100 million | About $5 | About $500 million |

The total goes up, but the cost per chip collapses. Real design costs vary widely with the technology; the shape of the curve is the point.

## Rent, build or hand-craft?

- **FPGA (rent):** a ready-made chip you program. It's the fastest start, but each unit costs more. Best for small runs.
- **Standard-cell ASIC (build):** your own chip, assembled from ready-made logic cells. Balanced cost once you make millions.
- **Full custom (hand-craft):** maximum control and the highest design effort. For extreme scale or speed.

Four questions decide it: how many chips, how much budget, how fast or efficient, and how soon? A washing machine chip and an AI server chip give very different answers.

## The world map, and India's place

- **USA:** design software and chip design.
- **UK:** Arm's processor IP.
- **Netherlands:** ASML, which makes the lithography machines that print patterns onto wafers. (In the video I put ASML under packaging; that was a slip.)
- **Taiwan and South Korea:** leading-edge fabs.
- **Asia more widely:** packaging and test.
- **India:** a design hub, with [nearly 20% of the world's chip design engineers](https://pib.gov.in/PressReleasePage.aspx?PRID=2148393).

Manufacturing is now growing in India too. Micron's assembly and test plant in Sanand [started commercial production in February 2026](https://www.pmindia.gov.in/en/news_updates/pm-inaugurates-micron-technologys-semiconductor-assembly-test-and-packaging-atmp-facility-in-sanandgujarat/), and Tata is building a fab in Dholera.

*Figures are approximate, based on public company reports and industry estimates.*
