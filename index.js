// index.js
// Building Weather Ops: a dashboard that shows the weather for managed
// buildings and turns the forecast into maintenance tasks.

// ---------------------------------------------------------------
// Imports and app setup
// ---------------------------------------------------------------
import express from "express"; // the web server
import axios from "axios"; // makes requests to the weather APIs
import path from "path"; // helps build file paths
import { fileURLToPath } from "url"; // used to rebuild __dirname below

// Create the Express app and choose a port to listen on.
const app = express();
// Hosting services give us the port in process.env.PORT.
// On your own computer that variable is empty, so we fall back to 3000.
const PORT = process.env.PORT || 3000;

// Lets Express read data sent from an HTML form (it appears in req.body).
app.use(express.urlencoded({ extended: true }));

// ES modules don't have __dirname built in, so we rebuild it.
// It is the folder this file lives in.
const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Use EJS as the template engine, and look for templates in views/.
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

// Serve the files in public/ (our CSS) straight to the browser.
app.use(express.static(path.join(__dirname, "public")));

// ---------------------------------------------------------------
// Forecast helper
// ---------------------------------------------------------------

// The address of the Open-Meteo forecast API (no API key needed).
const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";

// A simple memory of recent forecasts. The key is the building's
// coordinates; the value holds the data and the time we saved it.
const forecastCache = new Map();

// How long a saved forecast stays fresh: 10 minutes, in milliseconds.
const CACHE_MS = 10 * 60 * 1000;

// Asks Open-Meteo for the weather at a given latitude and longitude.
// If we fetched the same place in the last 10 minutes, reuse that answer
// instead of calling the API again (this avoids "429 Too Many Requests").
async function getForecast(lat, lon) {
  const key = `${lat},${lon}`;
  const cached = forecastCache.get(key);

  // Date.now() is the current time. If the saved copy is recent, use it.
  if (cached && Date.now() - cached.savedAt < CACHE_MS) {
    console.log("Using cached forecast for", key);
    return cached.data;
  }

  // Otherwise ask the API. Axios builds the URL for us:
  // FORECAST_URL?latitude=...&longitude=...
  const response = await axios.get(FORECAST_URL, {
    params: {
      latitude: lat,
      longitude: lon,
      // "current" = the weather right now.
      current: "temperature_2m,wind_speed_10m,precipitation",
      // "daily" = one value per day, which we turn into alerts later.
      daily:
        "temperature_2m_max,temperature_2m_min,precipitation_sum,wind_gusts_10m_max",
      // Use the building's local time zone so days line up correctly.
      timezone: "auto",
      // We only need 5 days.
      forecast_days: 5,
    },
    // Give up after 10 seconds so the page doesn't hang forever.
    timeout: 10000,
  });

  // Save the answer with the time, so the next request can reuse it.
  forecastCache.set(key, { savedAt: Date.now(), data: response.data });
  return response.data;
}

// ---------------------------------------------------------------
// Geocoding helper
// ---------------------------------------------------------------

// The address of the Open-Meteo geocoding API (city name -> coordinates).
const GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search";

// Looks up a city by name and returns its best match,
// or null if the API found nothing.
async function geocodeCity(cityName) {
  const response = await axios.get(GEOCODING_URL, {
    params: {
      name: cityName, // the text the user typed
      count: 1, // we only want the top match
      language: "en",
      format: "json",
    },
    timeout: 10000, // give up after 10 seconds
  });

  // When nothing matches, the API leaves out "results" entirely.
  // "?." avoids a crash, and "|| null" gives us a clear "not found".
  return response.data.results?.[0] || null;
}

// ---------------------------------------------------------------
// Buildings data (in memory)
// ---------------------------------------------------------------

// Our list of managed buildings. Each one has:
//   id        - a unique number we use to pick a building (e.g. ?id=2)
//   name      - what the team calls the building
//   city      - the city it is in
//   lat / lon - its coordinates, which the forecast API needs
// Because this is just a variable, it resets when the server restarts.
const buildings = [
  {
    id: 1,
    name: "Harbor Tower",
    city: "Manila",
    lat: 14.5995,
    lon: 120.9842,
  },
  {
    id: 2,
    name: "Northside Offices",
    city: "Cebu City",
    lat: 10.3157,
    lon: 123.8854,
  },
];

// The next id to hand out when a building is added.
// "let" (not "const") because this number changes.
let nextId = 3;

// ---------------------------------------------------------------
// Alert rules
// ---------------------------------------------------------------

// Turns the daily forecast into a list of maintenance alerts.
// It checks every day against 4 rules and returns an array like:
//   [{ day: "2026-12-29", level: "medium", text: "..." }, ...]
function buildAlerts(daily) {
  // If there is no forecast data, there is nothing to check.
  if (!daily) return [];

  const alerts = [];

  // daily.time has one date per day, so we loop once for each day.
  // "index" is the position (0, 1, 2...) and lets us read the same
  // position in the other lists (gusts, rain, temperatures).
  daily.time.forEach((day, index) => {
    const gusts = daily.wind_gusts_10m_max[index];
    const rain = daily.precipitation_sum[index];
    const high = daily.temperature_2m_max[index];
    const low = daily.temperature_2m_min[index];

    // Rule 1: strong wind is a HIGH alert.
    if (gusts >= 50) {
      alerts.push({
        day,
        level: "high",
        text: `Gusts up to ${gusts} km/h: suspend window cleaning and secure rooftop equipment.`,
      });
    }

    // Rule 2: heavy rain is a MEDIUM alert.
    if (rain >= 10) {
      alerts.push({
        day,
        level: "medium",
        text: `${rain} mm of rain expected: clear roof drains and check basement pumps.`,
      });
    }

    // Rule 3: very hot day is a MEDIUM alert.
    if (high >= 33) {
      alerts.push({
        day,
        level: "medium",
        text: `High of ${high}°C: pre-cool the building and watch chiller load.`,
      });
    }

    // Rule 4: cold night is a LOW alert.
    if (low <= 12) {
      alerts.push({
        day,
        level: "low",
        text: `Low of ${low}°C: check heating and exposed pipes.`,
      });
    }
  });

  return alerts;
}

// ---------------------------------------------------------------
// Error messages
// ---------------------------------------------------------------

// Messages for problems with the "Add a building" form.
// The POST route redirects to /?error=<code>, and the home route
// looks the code up here. Using fixed codes (instead of putting
// text in the URL) means nobody can make the page show a message
// we didn't write.
const FORM_ERRORS = {
  missing: "Please enter both a building name and a city.",
  notfound: "We couldn't find that city. Check the spelling and try again.",
  lookup:
    "We couldn't look up that city right now. Please try again in a moment.",
};

// Turns a technical Axios error into a short message for the user.
// The technical details still go to the terminal (console.error),
// but the user only sees plain language.
function describeApiError(error) {
  // The request took longer than our timeout.
  if (error.code === "ECONNABORTED" || error.code === "ETIMEDOUT") {
    return "The weather service took too long to respond. Please try again.";
  }
  // 429 means the weather service is limiting how often we can ask.
  if (error.response?.status === 429) {
    return "The weather service is busy right now. Please wait a minute and try again.";
  }
  // The service answered, but with an error status (400, 500, ...).
  if (error.response) {
    return "The weather service had a problem. Please try again later.";
  }
  // We sent the request but never got an answer (network problem).
  if (error.request) {
    return "We couldn't reach the weather service. Check your internet connection and try again.";
  }
  // Anything else, such as a bug in our own code.
  return "Something went wrong while loading the forecast.";
}

// ---------------------------------------------------------------
// Routes
// ---------------------------------------------------------------

// Home route. The building is chosen with a query string, e.g. /?id=2
app.get("/", async (req, res) => {
  // req.query.id is always text (like "2"), so Number() turns it into a number.
  const requestId = Number(req.query.id);

  // Find the building with that id. If none is found (or no id was given),
  // fall back to the first building in the list.
  const selected =
    buildings.find((building) => building.id === requestId) || buildings[0];

  // If the form redirected here with ?error=<code>, find its message.
  // If the code is unknown, this is undefined, so "|| null" gives null.
  const formError = FORM_ERRORS[req.query.error] || null;

  try {
    // Ask Open-Meteo for this building's forecast, using its coordinates.
    const forecast = await getForecast(selected.lat, selected.lon);

    // Render views/index.ejs and hand it the data. Inside the template,
    // each key below becomes a variable with the same name.
    res.render("index.ejs", {
      buildings,
      selected,
      current: forecast.current,
      daily: forecast.daily,
      alerts: buildAlerts(forecast.daily),
      error: formError, // null, or a form message to show above the page
    });
  } catch (error) {
    // The technical reason goes to the terminal for us...
    console.error("Forecast request failed:", error.message);

    // ...and the user gets a friendly message plus the same data names,
    // with current and daily set to null so the template knows the
    // forecast is missing. 502 = "bad gateway": the service behind us failed.
    res.status(502).render("index.ejs", {
      buildings,
      selected,
      current: null,
      daily: null,
      alerts: [],
      error: describeApiError(error),
    });
  }
});

// Handles the "Add a building" form (fields: name, city).
// On any problem it redirects home with an error code instead of
// showing a blank page of text.
app.post("/buildings", async (req, res) => {
  // trim() removes accidental spaces at the start and end.
  const name = (req.body.name || "").trim();
  const city = (req.body.city || "").trim();

  // Both fields are required.
  if (!name || !city) {
    return res.redirect("/?error=missing");
  }

  try {
    // Ask the geocoding API where this city is.
    const place = await geocodeCity(city);

    // The API found no city with that name.
    if (!place) {
      return res.redirect("/?error=notfound");
    }

    // Build the new building and add it to our list.
    const newBuilding = {
      id: nextId++, // use the current id, then add 1 for next time
      name,
      city: place.name, // the official name from the API
      lat: place.latitude,
      lon: place.longitude,
    };
    buildings.push(newBuilding);

    // Redirecting after a POST means refreshing the page
    // won't submit the form a second time.
    res.redirect(`/?id=${newBuilding.id}`);
  } catch (error) {
    // The lookup itself failed (network, timeout, API down).
    console.error("Geocoding request failed:", error.message);
    res.redirect("/?error=lookup");
  }
});

// ---------------------------------------------------------------
// Start the server
// ---------------------------------------------------------------
app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
