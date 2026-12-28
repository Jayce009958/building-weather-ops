# Building Weather Ops

A dashboard that shows the weather for managed buildings and turns the
forecast into maintenance tasks for the team.

Built as a capstone project for the Udemy Web Development Bootcamp.

![Building Weather Ops dashboard](screenshot.png)

## Features

- Building tabs: switch between managed buildings.
- Current conditions: temperature, wind and rain right now.
- Tasks for the team: the 5-day forecast turned into maintenance alerts
  (high, medium, low), or a message that routine maintenance can go ahead.
- 5-day forecast table.
- Add a building: type a name and a city, and the app finds its coordinates.
- Friendly error messages when the weather service or a city lookup fails.
- Responsive layout, dark mode and visible keyboard focus.

## Alert rules

| Level  | Rule                  | Suggested tasks                                   |
| ------ | --------------------- | ------------------------------------------------- |
| High   | Wind gusts >= 50 km/h | Suspend window cleaning, secure rooftop equipment |
| Medium | Rain >= 10 mm         | Clear roof drains, check basement pumps           |
| Medium | High >= 33 °C         | Pre-cool the building, watch chiller load         |
| Low    | Low <= 12 °C          | Check heating and exposed pipes                   |

## Tech stack

Node.js, Express, Axios, EJS, plain HTML and CSS (ES modules, no front-end frameworks).

APIs (no API key needed):

- Open-Meteo Forecast: https://api.open-meteo.com/v1/forecast
- Open-Meteo Geocoding: https://geocoding-api.open-meteo.com/v1/search

## How to run

You need [Node.js](https://nodejs.org) installed.

```bash
npm i
nodemon index.js
```

If `nodemon` is not found, use `npx nodemon index.js` instead.
Then open http://localhost:3000

## Project structure

```
building-weather-ops/
├── index.js          # Express server, routes, API calls, alert rules
├── views/
│   └── index.ejs     # The dashboard page (EJS template)
├── public/
│   └── styles.css    # Styles (variables, responsive, dark mode)
├── package.json
├── .gitignore
└── README.md
```

## Routes

| Method | Path         | What it does                                                   |
| ------ | ------------ | -------------------------------------------------------------- |
| GET    | `/`          | Shows the dashboard. Use `/?id=2` to pick a building.          |
| POST   | `/buildings` | Looks up a city, adds the building, and redirects to its page. |

## Deployment note

The app can be deployed to a Node host such as Render. It listens on
`process.env.PORT`, and `npm start` runs `node index.js`.

The free Open-Meteo API limits requests per IP address. On free shared
hosting, that shared address can be rate-limited (HTTP 429). The app handles
this with a friendly message and caches each forecast for 10 minutes. It runs
reliably on a local machine, which is how the screenshot above was taken.

## Notes

- Buildings are stored in memory, so added buildings disappear when the
  server restarts. A database would be the next step.
- If requests to Open-Meteo fail or time out on your network, check your
  internet connection, VPN or DNS settings.
