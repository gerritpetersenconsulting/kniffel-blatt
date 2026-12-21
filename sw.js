// Kniffel-Blatt: Service Worker für den Betrieb ohne Internet (Auftrag 4).
// Beim ersten Öffnen legt er alle Dateien des Blatts im Gerät ab. Danach
// kommt jede Datei zuerst aus dieser Ablage, das Blatt startet also auch
// unterwegs ohne Netz. Die Spielstände liegen nicht hier, sondern im
// localStorage der Seite; die Ablage enthält nur die Programmdateien.
//
// Neue Fassung veröffentlichen: FASSUNG unten hochzählen. Dann holt das
// Gerät beim nächsten Öffnen mit Netz alle Dateien neu und räumt die alte
// Ablage weg; die neue Fassung gilt ab dem übernächsten Start.
"use strict";

var FASSUNG = "2026-12-21-1";
var ABLAGE = "kniffel-blatt-" + FASSUNG;
var DATEIEN = [
  "./",
  "index.html",
  "style.css",
  "kniffel.js",
  "spiel.js",
  "app.js",
  "manifest.webmanifest",
  "icon-192.png",
  "icon-512.png",
  "icon-maskable-512.png",
  "apple-touch-icon.png"
];

// Installieren: alle Dateien frisch vom Server holen (am Zwischenspeicher
// des Browsers vorbei) und ablegen. Klappt eine nicht, bleibt die alte Fassung.
self.addEventListener("install", function (ereignis) {
  ereignis.waitUntil(
    caches.open(ABLAGE).then(function (ablage) {
      return ablage.addAll(DATEIEN.map(function (datei) {
        return new Request(datei, { cache: "reload" });
      }));
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

// Aktivieren: alte Ablagen dieses Blatts entfernen (nur die eigenen, andere
// Seiten unter derselben Adresse bleiben unberührt).
self.addEventListener("activate", function (ereignis) {
  ereignis.waitUntil(
    caches.keys().then(function (namen) {
      return Promise.all(namen.filter(function (name) {
        return name.indexOf("kniffel-blatt-") === 0 && name !== ABLAGE;
      }).map(function (name) {
        return caches.delete(name);
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

// Abrufen: eigene Dateien zuerst aus der Ablage. Aufrufe mit Zusätzen wie
// ?spieler=4 bekommen dieselbe Seite. Alles andere geht wie immer ins Netz;
// ohne Netz bekommt das Öffnen der Seite trotzdem das Blatt.
self.addEventListener("fetch", function (ereignis) {
  var anfrage = ereignis.request;
  if (anfrage.method !== "GET") { return; }
  if (new URL(anfrage.url).origin !== self.location.origin) { return; }
  ereignis.respondWith(
    caches.open(ABLAGE).then(function (ablage) {
      return ablage.match(anfrage, { ignoreSearch: true }).then(function (treffer) {
        if (treffer) { return treffer; }
        return fetch(anfrage).catch(function (fehler) {
          if (anfrage.mode === "navigate") {
            return ablage.match("index.html").then(function (seite) {
              if (seite) { return seite; }
              throw fehler;
            });
          }
          throw fehler;
        });
      });
    })
  );
});
