# Hush

Hush is a calm, distraction-free focus timer for people who want to work
without noisy notifications, streaks, or unnecessary setup. It is a responsive
landing page and interactive concept project built with plain HTML, CSS, and
JavaScript.

The timer in the hero is fully interactive: start, pause, reset, switch between
focus and break modes, track completed sessions, and finish a focus session.

## Features

- Focus timer with focus, short-break, and long-break modes
- Progress ring and completed-session indicators
- Custom focus and break durations
- Task list with the ability to send a task directly to the timer
- Daily focus statistics and weekly focus overview
- Planning tool for scheduling tasks
- Ambient sounds and music controls
- Keyboard shortcuts: press **Space** to start or pause, or **Enter** in the
  task field to start
- Color-swap theme using Charcoal and Pale Ivory, persisted with `localStorage`
- Monthly and yearly pricing toggle
- FAQ accordion and validated email form
- Count-up statistics and scroll-reveal animations
- Responsive layout for mobile, tablet, and desktop
- Reduced-motion support for accessibility

## Tech Stack

- HTML5
- CSS3 with custom properties and responsive layouts
- Vanilla JavaScript
- No frameworks or build tools

## Getting Started

### Run locally

1. Clone or download this repository.
2. Open the project folder in VS Code.
3. Right-click `index.html` and select **Open with Live Server**.

You can also open `index.html` directly in a browser, although a local server
is recommended for the best development experience.

## Project Structure

```text
.
├── index.html       # Page structure and content
├── css/
│   └── style.css    # Layout, components, themes, and responsive styles
├── js/
│   └── main.js      # Timer and interactive behavior
├── assets/
│   └── Hush.png     # Project icon
└── README.md
```

## Color Palette

| Name | Hex |
|------|-----|
| Charcoal | `#2A2529` |
| Pale Ivory | `#F3F0E7` |

The rest of the interface uses tints of these two colors. They are defined as
CSS variables at the top of `css/style.css`.

## Project Status

Hush is currently a concept project. The timer and front-end interactions work
in the browser, but there is no separate app or backend yet. The email form
validates input locally and does not send or store submissions.

## License

This project is available for learning and portfolio purposes.
