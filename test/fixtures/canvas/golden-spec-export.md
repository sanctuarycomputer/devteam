# checkout

Cite a node as `canvas:checkout@tree:0123456789abcdef0123456789abcdef01234567#<node id>`

## Pages

- `checkout` ` Checkout `, page
  - `summary` ` Summary `, frame: a column, `space.m` apart, 24 px in above and below, `space.m` in at the sides, children stretched, packed at the start; 360 px wide, hugs the height; at 40 px, 40 px; fill `color.surface`; stroke `#d0d4dc`, 1 px; corners `space.s`; clips its layers
    - `heading` ` Heading `, text: fills the width, hugs the height; font `type.heading`; color `color.ink`; aligned left
      - text ` Order summary `
    - `rule` ` Rule `, rect: fills the width, 2 px high; fill `color.line`
    - `photo` ` Photo `, image: `images/429be16d0a91e377.png`, cover; fills the width, 96 px high; corners 8 px
    - `line` ` Line `, frame: a row, 8 px apart, children centered, spread out; fills the width, hugs the height
      - `dot` ` Dot `, ellipse: 12 px wide, 12 px high; fill `color.brand`; stroke `#fff`, 1 px
      - `leaf` ` Leaf `, vector: 16 px wide, 16 px high; fill `#fde68a`; stroke `color.brand`, 2 px
      - `note` ` Note `, text: fills the width, hugs the height; font `family.display` `space.m`, weight `weight.bold`, line height `ratio.tight`; color `#555555`; aligned right; opacity 0.8
        - text ` Two items, sent tomorrow `
    - `actions` ` Actions `, frame: a row, `space.s` apart, children at the start, packed at the end; fills the width, hugs the height
      - `later` ` Later `, instance: of `button` ` Button `; hugs the width, hugs the height
      - `pay` ` Pay `, instance: of `button` ` Button `, variant `primary`; hugs the width, hugs the height
        - prop `label` ` Pay now `
        - prop `marked` yes
        - `button-face` ` Face `: `layout.gap` 12 px
        - `button-label` ` Label `: `color` `#fef3c7`
  - `plans` ` Plans `, frame: a grid, columns 120 px, 1fr, 2fr, rows 48 px, auto, `space.s` apart, 8 px in; 400 px wide, hugs the height; at 440 px, 40 px; fill `#f3f4f6`
    - `plan-a` ` Plan A `, rect: fills the width, fills the height; fill `#bfdbfe`
    - `plan-b` ` Plan B `, rect: fills the width, fills the height; fill `#bbf7d0`; corners `space.s`
    - `plan-c` ` Plan C `, text: fills the width, fills the height; font mono 14 px, weight 400, line height 1.5; color `color.ink`; aligned center
      - text ` Yearly `
    - `plan-d` ` Plan D `, ellipse: 32 px wide, 32 px high; fill `#fecaca`
    - `plan-e` ` Plan E `, rect: fills the width, fills the height; stroke `color.ink`, 3 px
  - `board` ` Board `, frame: no layout, its layers placed by hand; 240 px wide, 140 px high; at 440 px, 200 px; fill `#fff7ed`
    - `badge` ` Badge `, rect: 72 px wide, 24 px high; at 180 px, -12 px; fill `color.brand`; corners 12 px
  - `button` ` Button `, component: a row, children at the start, packed at the start; hugs the width, hugs the height; at 440 px, 380 px; stroke `color.ink`, 1 px; corners 6 px; clips its layers
    - `button-face` ` Face `, frame: a row, 8 px apart, 8 px in above and below, 16 px in at the sides, children centered, packed at the start; hugs the width, hugs the height; fill `color.surface`
      - `button-mark` ` Mark `, ellipse: 10 px wide, 10 px high; fill `#f59e0b`
      - `button-label` ` Label `, text: hugs the width, hugs the height; font sans 14 px, weight 700, line height 1.5; color `color.ink`; aligned left
        - text ` Button `

## Components

- `button` ` Button `
  - prop `label`, a text, sets `button-label` ` Label ` `text`, default ` Later `
  - prop `marked`, yes or no, sets `button-mark` ` Mark ` `visible`, default no
  - variant `primary`
    - `button-face` ` Face `: `fill` `color.brand`
    - `button-label` ` Label `: `color` `#ffffff`

## Tokens

- `color.brand`, color: `rgb(51 102 204 / 1)`
- `color.ink`, color: `rgb(17 17 51 / 1)`
- `color.surface`, color: `rgb(255 255 255 / 1)`
- `color.line`, color: `rgb(0 0 0 / 0.2)`
- `space.s`, dimension: 8 px
- `space.m`, dimension: 16 px
- `family.display`, fontFamily: serif
- `weight.bold`, fontWeight: 700
- `ratio.tight`, number: 1.25
- `type.heading`, typography: serif 24 px, weight 700, line height 1.25, letter spacing 0.5 px

## Loose layers

- `badge` ` Badge ` in `board` ` Board `, page `checkout`: placed by hand, so the code places it absolutely

## Cut layers

- None: the web export writes every layer whole
