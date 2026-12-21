// Kniffel-Blatt als Seite: zeigt das Blatt, die Startseite, die Auswahl und die früheren Spiele.
// Die Spiellogik (wer am Zug ist, Verlauf, Speichern) kommt aus window.Spiel (spiel.js),
// alle Regeln und Summen aus window.Kniffel (kniffel.js). app.js rechnet nichts selbst.
// index.html?spieler=2 bis 6 startet ein Prüfspiel unter eigenem Schlüssel.
// Auftrag 4: dezente Bewegungen (Aufleuchten, Summen zählen hoch, grünes Band,
// Weihnachtsmütze, Würfelfeuerwerk, Konfetti), alle aus bei „Bewegung reduzieren“,
// und der Service Worker für den Betrieb ohne Internet.
(function () {
  "use strict";

  var K = window.Kniffel;
  var S = window.Spiel;

  // Bewegungen nur, wenn „Bewegung reduzieren“ aus ist. Bei jedem Aufruf neu
  // gefragt, falls jemand die Einstellung während des Spiels ändert.
  var wenigBewegung = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  function bewegungErlaubt() {
    return !(wenigBewegung && wenigBewegung.matches);
  }

  // Safari zeigt :active beim Antippen nur, wenn irgendwo touchstart lauscht.
  document.addEventListener("touchstart", function () {}, { passive: true });

  // ---------- Kleine Bilder (SVG) ----------
  var SVG_NS = "http://www.w3.org/2000/svg";
  function svgElement(tag, merkmale) {
    var el = document.createElementNS(SVG_NS, tag);
    Object.keys(merkmale || {}).forEach(function (name) { el.setAttribute(name, merkmale[name]); });
    return el;
  }

  // Augen eines Würfels, Lage im Quadrat von 0 bis 1.
  var AUGEN = {
    1: [[0.5, 0.5]],
    2: [[0.27, 0.27], [0.73, 0.73]],
    3: [[0.27, 0.27], [0.5, 0.5], [0.73, 0.73]],
    4: [[0.27, 0.27], [0.73, 0.27], [0.27, 0.73], [0.73, 0.73]],
    5: [[0.27, 0.27], [0.73, 0.27], [0.5, 0.5], [0.27, 0.73], [0.73, 0.73]],
    6: [[0.27, 0.24], [0.73, 0.24], [0.27, 0.5], [0.73, 0.5], [0.27, 0.76], [0.73, 0.76]]
  };

  // Würfelbild mit n Augen; mitRahmen zeichnet den Würfel selbst dazu.
  function augenBild(n, mitRahmen, klasse) {
    var svg = svgElement("svg", { viewBox: "0 0 24 24", "aria-hidden": "true" });
    if (klasse) { svg.setAttribute("class", klasse); }
    if (mitRahmen) {
      svg.appendChild(svgElement("rect", { x: "1.5", y: "1.5", width: "21", height: "21", rx: "5" }));
    }
    (AUGEN[n] || []).forEach(function (p) {
      svg.appendChild(svgElement("circle", {
        cx: String(1.5 + p[0] * 21), cy: String(1.5 + p[1] * 21), r: n === 1 ? "2.7" : "2.15"
      }));
    });
    return svg;
  }

  // Weihnachtsmütze, selbst gezeichnet: rote Spitze, weißer Rand und Bommel.
  var MUETZE_SVG =
    '<svg viewBox="0 0 40 34" aria-hidden="true">' +
    '<path d="M5.5 24C7 14.5 12.5 6.5 21 5.6C27.2 5 31.6 6.9 34.2 10.6C30.6 11.2 29.4 15.6 31.4 24Z" fill="#cf3a43"/>' +
    '<path d="M21 5.6C27.2 5 31.6 6.9 34.2 10.6C32.2 10.9 30.9 12.4 30.3 14.6C28.6 10.2 25.4 7.2 21 5.6Z" fill="#a8262f"/>' +
    '<rect x="2.5" y="21.5" width="31.5" height="9" rx="4.5" fill="#fbfaf6"/>' +
    '<rect x="2.5" y="26.5" width="31.5" height="4" rx="2" fill="#e6e2d8"/>' +
    '<circle cx="34.4" cy="10.8" r="4.3" fill="#fbfaf6"/>' +
    '<circle cx="35.4" cy="12" r="2.2" fill="#e6e2d8"/>' +
    '</svg>';
  function muetzeElement() {
    var mutze = document.createElement("span");
    mutze.className = "muetze";
    mutze.hidden = true;
    mutze.innerHTML = MUETZE_SVG;   // fester Text aus dieser Datei, keine Eingabe
    return mutze;
  }

  // Ein Element neu animieren: Klasse entfernen, Umbruch erzwingen, wieder setzen.
  function neuAnimieren(el, klasse) {
    if (!bewegungErlaubt()) { return; }
    el.classList.remove(klasse);
    void el.offsetWidth;
    el.classList.add(klasse);
  }
  // Kein Durchklicken: Schließt ein Fingertipp eine Auswahl schon bei
  // pointerup, schickt der Browser nach touchend noch mousedown und click an
  // das Element, das dann unter dem Finger liegt. Ein Feld darunter bekäme so
  // den Fokus (ein Namensfeld sogar die Tastatur). preventDefault auf touchend
  // unterdrückt genau diese nachgeschobenen Ereignisse dieses einen Tipps.
  // Nur für Fenster, deren Knöpfe auf pointerup hören; mit nurSelbst nur für
  // den Rand daneben.
  function keinDurchklicken(el, nurSelbst) {
    el.addEventListener("touchend", function (e) {
      if (nurSelbst && e.target !== el) { return; }
      if (e.cancelable) { e.preventDefault(); }
    });
  }

  document.addEventListener("animationend", function (e) {
    var el = e.target;
    if (!el || !el.classList) { return; }
    ["aufleuchten", "pop", "bonus-glanz", "landen"].forEach(function (k) { el.classList.remove(k); });
  });

  // ---------- Prüfhilfe ?spieler=2 bis 6 ----------
  function pruefmodus() {
    var treffer = /[?&]spieler=(\d+)/.exec(window.location.search);
    var zahl = treffer ? parseInt(treffer[1], 10) : 0;
    if (!(zahl >= 2 && zahl <= 6)) { return null; }
    return zahl;
  }
  var pruefzahl = pruefmodus();
  var schluessel = pruefzahl ? S.SCHLUESSEL_TEST : S.SCHLUESSEL;

  // Prüfhilfe ?fastvoll=1: alle Blätter sind schon gefüllt, nur bei Spieler N
  // bleibt chance leer und N ist am Zug. Jeder Spieler hat 173 Punkte plus Chance.
  function pruefFastvoll() {
    return pruefzahl !== null && /[?&]fastvoll=1(&|$)/.test(window.location.search);
  }
  var pruefFastvollAn = pruefFastvoll();

  // Blatt für die Prüfhilfe: feste Werte, chance = 10 plus Spielerindex.
  function pruefBlatt(spielerIndex) {
    var blatt = K.leeresBlatt();
    blatt.einser = 3; blatt.zweier = 6; blatt.dreier = 9;
    blatt.vierer = 12; blatt.fuenfer = 15; blatt.sechser = 18;
    blatt.dreierpasch = 20; blatt.viererpasch = 0; blatt.fullhouse = 25;
    blatt.kleinestrasse = 30; blatt.grossestrasse = 0; blatt.kniffel = 0;
    blatt.chance = 10 + spielerIndex;   // Spieler 1: 10, Spieler 2: 11 und so weiter
    return blatt;
  }

  // ---------- Spielstand ----------
  var zustand = null;        // der ganze Stand aus window.Spiel
  var speicherMoglich = true;

  // ---------- Festlegungen zur Anzeige ----------
  var ZEILEN_OBEN = [
    { feld: "einser",   name: "Einser",   hinweis: "nur Einser zählen" },
    { feld: "zweier",   name: "Zweier",   hinweis: "nur Zweier zählen" },
    { feld: "dreier",   name: "Dreier",   hinweis: "nur Dreier zählen" },
    { feld: "vierer",   name: "Vierer",   hinweis: "nur Vierer zählen" },
    { feld: "fuenfer",  name: "Fünfer",   hinweis: "nur Fünfer zählen" },
    { feld: "sechser",  name: "Sechser",  hinweis: "nur Sechser zählen" }
  ];
  var ZEILEN_UNTEN = [
    { feld: "dreierpasch",  name: "Dreierpasch",  hinweis: "alle Augen zählen" },
    { feld: "viererpasch",  name: "Viererpasch",  hinweis: "alle Augen zählen" },
    { feld: "fullhouse",    name: "Full House",   hinweis: "25 Punkte" },
    { feld: "kleinestrasse", name: "Kleine Straße", hinweis: "30 Punkte" },
    { feld: "grossestrasse", name: "Große Straße", hinweis: "40 Punkte" },
    { feld: "kniffel",      name: "Kniffel",      hinweis: "50 Punkte" },
    { feld: "chance",       name: "Chance",       hinweis: "alle Augen zählen" }
  ];
  var AUGENZAHL = { einser: 1, zweier: 2, dreier: 3, vierer: 4, fuenfer: 5, sechser: 6 };

  function feldAnzeigeName(feld) {
    var i;
    for (i = 0; i < ZEILEN_OBEN.length; i++) {
      if (ZEILEN_OBEN[i].feld === feld) { return ZEILEN_OBEN[i].name; }
    }
    for (i = 0; i < ZEILEN_UNTEN.length; i++) {
      if (ZEILEN_UNTEN[i].feld === feld) { return ZEILEN_UNTEN[i].name; }
    }
    return feld;
  }

  function element(tag, klass, text) {
    var el = document.createElement(tag);
    if (klass) { el.className = klass; }
    if (text !== undefined) { el.textContent = text; }
    return el;
  }

  // ---------- Meldungen in der Kopfleiste (K18) ----------
  // Ein einziger Zeitgeber und eine einzige Funktion für die ganze Seite:
  // jede neue Meldung ersetzt die alte samt Zeitgeber.
  var meldungTimer = null;

  function meldungLaedt() {
    return meldungTimer !== null;
  }

  function meldungLoeschen() {
    if (meldungTimer) { clearTimeout(meldungTimer); meldungTimer = null; }
    document.getElementById("am-zug-text").classList.remove("fehler-hinweis");
  }

  function zeigeFehler(text) {
    meldungLoeschen();
    var kopfText = document.getElementById("am-zug-text");
    kopfText.textContent = text;
    kopfText.classList.add("fehler-hinweis");
    meldungTimer = setTimeout(function () {
      meldungTimer = null;
      kopfText.classList.remove("fehler-hinweis");
      aktualisieren();
    }, 4000);
  }

  function zeigeHinweis(text) {
    meldungLoeschen();
    document.getElementById("am-zug-text").textContent = text;
    meldungTimer = setTimeout(function () {
      meldungTimer = null;
      aktualisieren();
    }, 4000);
  }

  // ---------- Blatt aufbauen (Aufbau steht fest, Namen kommen aus dem Stand) ----------
  var blattElement = document.getElementById("blatt");
  var zellen = {};   // "spielerIndex:feld" -> Zellen-Element für die Anzeige
  var kopfZellen = [];   // Spaltenkopf je Spieler (Name antippen = am Zug)

  var kopfNamen = [];    // Text des Namens im Spaltenkopf
  var kopfMuetzen = [];  // Weihnachtsmütze je Spaltenkopf

  var raster = element("div", "raster");

  // Grünes Band hinter der Spalte des Spielers am Zug (liegt absolut im Raster).
  var band = element("div", "spalten-band");
  band.hidden = true;
  band.setAttribute("aria-hidden", "true");
  raster.appendChild(band);

  // Kopfzeile: leere Ecke plus Spielernamen. Der Name ist antippbar (44 × 44),
  // um diesen Spieler zum Spieler am Zug zu machen.
  raster.appendChild(element("div", "kopf", ""));
  for (var k = 0; k < 6; k++) {
    var kopf = element("button", "kopf kopf-knopf");
    kopf.type = "button";
    kopf.hidden = true;
    var kopfInhalt = element("span", "kopf-inhalt");
    var kopfMuetze = muetzeElement();
    var kopfName = element("span", "kopf-name");
    kopfInhalt.appendChild(kopfMuetze);
    kopfInhalt.appendChild(kopfName);
    kopf.appendChild(kopfInhalt);
    (function (index) {
      kopf.addEventListener("pointerup", function (e) {
        if (e.pointerType === "mouse" && e.button !== 0) { return; }
        if (S.wechsleZug(zustand, index)) { nachSchritt(); }
      });
    })(k);
    kopfZellen.push(kopf);
    kopfNamen.push(kopfName);
    kopfMuetzen.push(kopfMuetze);
    raster.appendChild(kopf);
  }

  // Feldname links: oben mit Würfelbild, darunter ein kleiner Hinweis.
  function feldnameElement(name, hinweis, feld) {
    var spalte = element("div", "feldname");
    if (AUGENZAHL[feld]) { spalte.appendChild(augenBild(AUGENZAHL[feld], true, "augen-bild")); }
    var text = element("span", "feldname-text");
    text.appendChild(element("span", null, name));
    if (hinweis) { text.appendChild(element("span", "hinweis", hinweis)); }
    spalte.appendChild(text);
    return spalte;
  }

  // Eine Zeile mit Feldnamen links und je Spieler eine Zelle.
  function zeileFeld(name, hinweis, feld) {
    raster.appendChild(feldnameElement(name, hinweis, feld));
    for (var i = 0; i < 6; i++) {
      // Eingabefeld: mit dem Pencil per Kritzeln (Scribble) direkt beschreibbar.
      // Wichtig: hier und auf den Eltern KEIN user-select: none.
      var zelle = element("input", "zelle");
      zelle.type = "text";
      zelle.inputMode = "none";
      zelle.setAttribute("autocomplete", "off");
      zelle.setAttribute("autocorrect", "off");
      zelle.setAttribute("autocapitalize", "off");
      zelle.setAttribute("spellcheck", "false");
      zelle.setAttribute("enterkeyhint", "done");
      zelle.setAttribute("data-feld", feld);
      zelle.setAttribute("data-spieler", i);
      zelle.setAttribute("aria-label", feldAnzeigeName(feld) + " von Spieler " + (i + 1));
      zellen[i + ":" + feld] = zelle;
      verdrahteZelle(zelle, i, feld);
      raster.appendChild(zelle);
    }
  }

  // ---------- Kritzeln (Auftrag 3b) ----------
  // Finger und Maus öffnen wie bisher die Auswahl; der Pencil wird nicht
  // abgefangen, damit Scribble ins Feld schreiben kann.
  function verdrahteZelle(zelle, spielerIndex, feld) {
    var timer = null;         // 900-ms-Zeitgeber nach dem letzten input
    var merker = null;        // { wert, text } beim Fokus, für die Markierung

    // Nach 900 ms Ruhe den erkannten Text auswerten und eintragen.
    function auswerten() {
      if (!zustand) { return; }   // vor „Los geht's“ gibt es kein Spiel
      var text = zelle.value;
      var ergebnis = S.lies(feld, text);
      var blatt = zustand.spieler[spielerIndex].blatt;
      var gefuellt = !(blatt[feld] === null || blatt[feld] === undefined);

      if (ergebnis.art === "ok" || ergebnis.art === "gestrichen") {
        zelle.classList.remove("fehler");
        meldungLoeschen();   // jeder Schritt beendet eine laufende Meldung
        var warAmZug = zustand.amZug === spielerIndex;
        S.eintragen(zustand, spielerIndex, feld, ergebnis.wert);
        nachSchritt();
        zelle.blur();
        if (!warAmZug) {
          zeigeHinweis("Bei " + zustand.spieler[spielerIndex].name +
            " eingetragen. " + zustand.spieler[zustand.amZug].name + " ist am Zug.");
        }
        return;
      }
      if (ergebnis.art === "leer") {
        // Durchkritzeln löscht: nur wenn das Feld vorher einen Wert hatte.
        if (gefuellt) {
          S.leeren(zustand, spielerIndex, feld);
          nachSchritt();
        }
        // K16: nach dem Durchkritzeln verliert das Feld den Fokus, wie nach ok.
        zelle.blur();
        return;
      }
      // nein oder unklar: nichts eintragen, roter Rahmen und Hinweis.
      // K16: das Feld zeigt wieder seinen gespeicherten Wert (leer oder den
      // alten Wert), bleibt im Fokus und markiert ihn, damit die nächste
      // Schrift den Fehler ersetzt. Roter Rahmen und Hinweis bleiben bis zum
      // nächsten input oder 4 Sekunden.
      if (ergebnis.art === "nein") {
        zelle.classList.add("fehler");
        zeigeFehler(ergebnis.wert + " passt nicht zu " + feldAnzeigeName(feld) +
          ". Erlaubt: " + K.erlaubteWerte(feld).join(", ") + ".");
      } else if (ergebnis.haken) {
        // Haken (Auftrag 3d) in einem Feld ohne feste Punkte: wie unklar,
        // nur mit eigenem Hinweis.
        zelle.classList.add("fehler");
        zeigeFehler("Ein Haken geht nur bei Full House, Straßen und Kniffel. " +
          "Bitte die Punkte schreiben.");
      } else {
        zelle.classList.add("fehler");
        zeigeFehler("Keine Zahl erkannt. Bitte etwas größer schreiben.");
      }
      var wert = zustand.spieler[spielerIndex].blatt[feld];
      zelle.value = (wert === null || wert === undefined) ? "" : String(wert);
      if (zelle.value !== "") { zelle.select(); }
    }

    zelle.addEventListener("input", function () {
      if (timer) { clearTimeout(timer); }
      timer = setTimeout(function () {
        timer = null;
        auswerten();
      }, 900);
    });

    // Fokus auf einem gefüllten Feld: Wert merken; hat er sich bis zum
    // nächsten Takt nicht geändert, alles markieren, damit neue Schrift
    // den alten Wert ersetzt. Ein leeres Feld nie markieren.
    zelle.addEventListener("focus", function () {
      merker = { wert: zelle.value, text: zelle.value };
      setTimeout(function () {
        if (document.activeElement === zelle && merker &&
            zelle.value === merker.wert && zelle.value !== "") {
          zelle.select();
        }
      }, 0);
    });

    // Verlassen des Felds: gespeicherten Wert zeigen, Fehler zurücknehmen.
    zelle.addEventListener("blur", function () {
      merker = null;
      if (timer) { clearTimeout(timer); timer = null; }
      zelle.classList.remove("fehler");
      if (zustand) { aktualisieren(); }   // vor „Los geht's“ ist noch kein Spiel da
    });

    // Einfügen abfangen (Auftrag 3d): Auf den Eingabefeldern gibt es nichts
    // einzufügen. Ein langes Stillhalten des Stifts löst sonst ein Einfügen
    // aus (insertFromPaste/insertFromDrop) und löscht den Wert. Kritzeln
    // selbst (insertText oder leerer inputType) bleibt unberührt.
    zelle.addEventListener("beforeinput", function (e) {
      if (e.inputType === "insertFromPaste" || e.inputType === "insertFromDrop") {
        e.preventDefault();
      }
    });
    zelle.addEventListener("paste", function (e) {
      e.preventDefault();
    });

    // Finger: touchend ohne Stylus abfangen (kein Fokus, keine Tastatur)
    // und die Auswahl öffnen. Der Pencil (touchType "stylus") wird nicht
    // angefasst, damit Kritzeln funktioniert.
    // K15: Browser ohne touchType (Chrome mit Touch, Android) lassen durch:
    // nur "stylus" ausnehmen, nicht auf das Vorhandensein von touchType warten.
    // K23: Hat das Feld schon den Fokus (der Pencil hat es berührt, oder eine
    // Schrift wurde abgelehnt), öffnet der Finger trotzdem die Auswahl. Das
    // Feld verliert vorher den Fokus, damit keine Markierung stehen bleibt.
    zelle.addEventListener("touchend", function (e) {
      if (document.activeElement === zelle) { zelle.blur(); }
      var t = e.changedTouches && e.changedTouches[0];
      if (t && t.touchType !== "stylus") {
        e.preventDefault();
        oeffneAuswahl(spielerIndex, feld);
      }
    });

    // Maus am PC: pointerdown abfangen (kein Textcursor), pointerup öffnet.
    zelle.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "mouse") { e.preventDefault(); }
    });
    zelle.addEventListener("pointerup", function (e) {
      if (e.pointerType === "mouse" && e.button === 0) {
        oeffneAuswahl(spielerIndex, feld);
      }
    });
  }

  // Eine Summenzeile: Name links, je Spieler eine grau hinterlegte Zelle.
  // Eine Summenzeile: Name links, je Spieler eine hinterlegte Zelle mit Wert
  // und kleinem Zusatz. Die Endsumme bekommt eigene Klassen (Name und Zelle).
  function zeileSumme(schluessel, name, endsumme) {
    raster.appendChild(element("div", "summenname" + (endsumme ? " endsummenname" : ""), name));
    for (var i = 0; i < 6; i++) {
      var z = element("div", "summenzelle" + (endsumme ? " endsummenzelle" : ""));
      z.hidden = true;
      z.wertTeil = element("span", "wert");
      z.kleinTeil = element("span", "klein");
      z.kleinTeil.hidden = true;
      z.appendChild(z.wertTeil);
      z.appendChild(z.kleinTeil);
      zellen[i + ":" + schluessel] = z;
      raster.appendChild(z);
    }
  }

  // Inhalt einer Summenzeile: { zahl } oder { zahl: null, klein } (nur Zusatz).
  // Bonus: 35 erreicht, 0 verpasst (Spiel.bonusStand), sonst „noch X“.
  var SUMMEN = [
    ["summeOben", "Summe oben", function (b) { return { zahl: K.summeOben(b) }; }],
    ["bonus", "Bonus (ab 63)", function (b) {
      var stand = S.bonusStand(b);
      if (stand.art === "erreicht") { return { zahl: 35, art: stand.art }; }
      if (stand.art === "verpasst") { return { zahl: 0, art: stand.art }; }
      return { zahl: null, klein: "noch " + stand.noch, art: stand.art };
    }],
    ["gesamtOben", "Gesamt oben", function (b) { return { zahl: K.gesamtOben(b) }; }],
    ["summeUnten", "Summe unten", function (b) { return { zahl: K.summeUnten(b) }; }],
    ["gesamtObenUnten", "Gesamt oben", function (b) { return { zahl: K.gesamtOben(b) }; }],
    ["endsumme", "Endsumme", function (b) { return { zahl: K.endsumme(b) }; }]
  ];

  ZEILEN_OBEN.forEach(function (z) { zeileFeld(z.name, z.hinweis, z.feld); });
  zeileSumme("summeOben", "Summe oben");
  zeileSumme("bonus", "Bonus (ab 63)");
  zeileSumme("gesamtOben", "Gesamt oben");
  ZEILEN_UNTEN.forEach(function (z) { zeileFeld(z.name, z.hinweis, z.feld); });

  // Zeile „Weitere Kniffel (je 50)“ mit +1 und −1.
  (function () {
    raster.appendChild(feldnameElement("Weitere Kniffel", "je 50 Punkte", "extraKniffel"));
    for (var i = 0; i < 6; i++) {
      var zelle = element("div", "zelle mit-stepper");
      zelle.hidden = true;
      var minus = element("button", "stepper", "−1");
      var wert = element("span", "extra-wert", "0");
      var plus = element("button", "stepper", "+1");
      minus.type = plus.type = "button";
      (function (index) {
        minus.addEventListener("pointerup", function () {
          if (S.extraMinus(zustand, index)) { nachSchritt(); }
        });
        plus.addEventListener("pointerup", function () {
          if (S.extraPlus(zustand, index)) { nachSchritt(); }
        });
      })(i);
      zellen[i + ":extraKniffel"] = { zelle: zelle, wert: wert, minus: minus, plus: plus };
      zelle.appendChild(minus);
      zelle.appendChild(wert);
      zelle.appendChild(plus);
      raster.appendChild(zelle);
    }
  })();

  zeileSumme("summeUnten", "Summe unten");
  zeileSumme("gesamtObenUnten", "Gesamt oben");
  zeileSumme("endsumme", "Endsumme", true);

  blattElement.appendChild(raster);

  // ---------- Bewegungen auf dem Blatt (Auftrag 4) ----------
  // Was zuletzt angezeigt war, damit nur echte Änderungen aufleuchten.
  var letzterZustand = null;
  var letzteAnzeige = {};    // "i:feld" -> angezeigter Text
  var letzteZahl = {};       // "i:summe" -> angezeigte Zahl
  var letzteMuetzen = [];    // Spieler mit Mütze
  var zaehlLaeufe = {};      // laufendes Hochzählen je Summenzelle
  var bandSpalte = null;

  // Zahl in einer Summenzelle zeigen; mit Bewegung zählt sie vom alten Wert hoch.
  function zeigeZahl(zelle, schluesselZahl, ziel, mitBewegung) {
    var span = zelle.wertTeil;
    var alt = letzteZahl[schluesselZahl];
    letzteZahl[schluesselZahl] = ziel;
    if (zaehlLaeufe[schluesselZahl]) {
      window.cancelAnimationFrame(zaehlLaeufe[schluesselZahl]);
      delete zaehlLaeufe[schluesselZahl];
    }
    if (!mitBewegung || alt === undefined || alt === null || ziel === null || alt === ziel ||
        !bewegungErlaubt()) {
      span.textContent = ziel === null ? "" : String(ziel);
      return;
    }
    neuAnimieren(span, "pop");
    var start = null;
    var dauer = 480;
    function schritt(zeit) {
      if (start === null) { start = zeit; }
      var anteil = Math.min(1, (zeit - start) / dauer);
      var weich = 1 - Math.pow(1 - anteil, 3);
      span.textContent = String(Math.round(alt + (ziel - alt) * weich));
      if (anteil < 1) {
        zaehlLaeufe[schluesselZahl] = window.requestAnimationFrame(schritt);
      } else {
        delete zaehlLaeufe[schluesselZahl];
      }
    }
    zaehlLaeufe[schluesselZahl] = window.requestAnimationFrame(schritt);
  }

  // Grünes Band in die Spalte des Spielers am Zug; mit Bewegung gleitet es hinüber.
  function bandSetzen(spalte, mitBewegung) {
    if (spalte === null) {
      band.hidden = true;
      bandSpalte = null;
      return;
    }
    var vorher = (mitBewegung && !band.hidden && bandSpalte !== null && bandSpalte !== spalte &&
      bewegungErlaubt()) ? band.getBoundingClientRect() : null;
    band.hidden = false;
    // Anfang und Ende angeben: ein absolut gesetztes Kind mit nur einer Linie
    // reicht sonst bis an den rechten Rand des Rasters.
    band.style.gridColumn = (spalte + 2) + " / " + (spalte + 3);
    if (vorher) {
      var nachher = band.getBoundingClientRect();
      band.classList.remove("gleitet");
      band.style.transform = "translateX(" + (vorher.left - nachher.left) + "px)";
      void band.offsetWidth;
      band.classList.add("gleitet");
      band.style.transform = "";
    }
    bandSpalte = spalte;
  }

  // Mitte eines Elements auf dem Bildschirm.
  function mitteVon(el) {
    var r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  // ---------- Anzeige aktualisieren ----------
  // Bewegungen gibt es nur für Änderungen am selben Spiel: beim Laden, beim
  // ersten Bild eines neuen Spiels und bei „Bewegung reduzieren“ bleibt alles still.
  function aktualisieren() {
    var i, s, b, z;
    var anzahl = zustand ? zustand.spieler.length : 0;
    var mitBewegung = !!zustand && zustand === letzterZustand && bewegungErlaubt();
    if (zustand !== letzterZustand) {
      letzteAnzeige = {};
      letzteZahl = {};
      letzteMuetzen = [];
    }
    raster.style.setProperty("--spalten", anzahl || 1);

    // Spaltenköpfe: Name, antippbar, der Spieler am Zug bekommt die Akzentfarbe.
    // Nach Spielende ist niemand hervorgehoben (Auftrag 3c).
    var vollKopf = zustand ? S.istSpielVoll(zustand) : false;
    // Weihnachtsmütze vom 1. Dezember bis 6. Januar auf dem Namen des Führenden.
    var muetzen = (zustand && S.istWeihnachtszeit(new Date())) ? S.fuehrende(zustand) : [];
    for (i = 0; i < 6; i++) {
      var kopf = kopfZellen[i];
      if (i < anzahl) {
        kopf.hidden = false;
        kopfNamen[i].textContent = zustand.spieler[i].name;
        kopf.classList.toggle("am-zug", !vollKopf && zustand.amZug === i);
        var mitMuetze = muetzen.indexOf(i) >= 0;
        kopfMuetzen[i].hidden = !mitMuetze;
        if (mitMuetze && mitBewegung && letzteMuetzen.indexOf(i) < 0) {
          neuAnimieren(kopfMuetzen[i], "landen");
        }
      } else {
        kopf.hidden = true;
        kopfMuetzen[i].hidden = true;
      }
    }
    letzteMuetzen = muetzen;

    // Eingabefelder: leer, Zahl oder gestrichen („–“). Ein neuer Wert leuchtet
    // kurz auf; ein Kniffel bringt ein kleines Würfelfeuerwerk.
    K.FELDER.forEach(function (feld) {
      for (i = 0; i < 6; i++) {
        z = zellen[i + ":" + feld];
        if (i >= anzahl) { z.hidden = true; continue; }
        z.hidden = false;
        var wert = zustand.spieler[i].blatt[feld];
        var text;
        if (wert === null || wert === undefined) {
          text = "";
          z.classList.remove("gestrichen");
        } else if (wert === 0) {
          text = "–";
          z.classList.add("gestrichen");
        } else {
          text = String(wert);
          z.classList.remove("gestrichen");
        }
        z.value = text;
        var schluesselFeld = i + ":" + feld;
        var vorher = letzteAnzeige[schluesselFeld];
        if (mitBewegung && vorher !== undefined && vorher !== text && text !== "") {
          neuAnimieren(z, "aufleuchten");
          if (feld === "kniffel" && wert === 50) { kniffelFeuerwerk(z, 1); }
        }
        letzteAnzeige[schluesselFeld] = text;
      }
    });

    // Weitere Kniffel: „+1“ nur aktiv, wenn im Feld Kniffel 50 steht (Befund K6).
    // K11: hier ist der Eintrag ein Objekt { zelle, wert, minus, plus };
    // verstecken und tönen geht nur über die Zelle selbst.
    for (i = 0; i < 6; i++) {
      z = zellen[i + ":extraKniffel"];
      if (i >= anzahl) { z.zelle.hidden = true; continue; }
      z.zelle.hidden = false;
      s = zustand.spieler[i];
      var extra = s.blatt.extraKniffel || 0;
      var extraVorher = letzteAnzeige[i + ":extraKniffel"];
      z.wert.textContent = String(extra);
      if (mitBewegung && extraVorher !== undefined && extra > extraVorher) {
        neuAnimieren(z.wert, "pop");
        kniffelFeuerwerk(z.wert, 0.6);
      }
      letzteAnzeige[i + ":extraKniffel"] = extra;
      z.minus.disabled = !(extra > 0);
      z.plus.disabled = !S.kannPlus(zustand, i);
    }

    // Summenzeilen: Inhalt aus der einen Liste SUMMEN; Zahlen zählen hoch.
    for (i = 0; i < 6; i++) {
      if (i >= anzahl) {
        SUMMEN.forEach(function (eintrag) { zellen[i + ":" + eintrag[0]].hidden = true; });
        continue;
      }
      b = zustand.spieler[i].blatt;
      SUMMEN.forEach(function (eintrag) {
        var zelle = zellen[i + ":" + eintrag[0]];
        zelle.hidden = false;
        var ergebnis = eintrag[2](b);
        zeigeZahl(zelle, i + ":" + eintrag[0], ergebnis.zahl, mitBewegung);
        zelle.kleinTeil.textContent = ergebnis.klein || "";
        zelle.kleinTeil.hidden = !ergebnis.klein;
        if (eintrag[0] === "bonus") {
          var artVorher = letzteAnzeige[i + ":bonus"];
          zelle.classList.toggle("bonus-erreicht", ergebnis.art === "erreicht");
          zelle.classList.toggle("bonus-verpasst", ergebnis.art === "verpasst");
          if (mitBewegung && artVorher !== undefined && artVorher !== "erreicht" &&
              ergebnis.art === "erreicht") {
            neuAnimieren(zelle, "bonus-glanz");
            bonusFunkeln(zelle);
          }
          letzteAnzeige[i + ":bonus"] = ergebnis.art;
        }
      });
    }

    // Spalte des Spielers am Zug: Felder bekommen einen Akzentrahmen (K12),
    // dahinter liegt das grüne Band, das beim Zugwechsel hinübergleitet.
    // Nach Spielende (Auftrag 3c) ist keine Spalte hervorgehoben.
    var spielVoll = zustand ? S.istSpielVoll(zustand) : false;
    for (i = 0; i < 6; i++) {
      var amZug = !spielVoll && i < anzahl && zustand.amZug === i;
      for (var schluesselZelle in zellen) {
        if (!Object.prototype.hasOwnProperty.call(zellen, schluesselZelle)) { continue; }
        if (schluesselZelle.indexOf(i + ":") !== 0) { continue; }
        if (zellen[schluesselZelle].zelle) {
          // Stepper-Zelle: Kennzeichen auf der Zelle.
          zellen[schluesselZelle].zelle.classList.toggle("spalte-am-zug", amZug);
        } else if (zellen[schluesselZelle].classList) {
          zellen[schluesselZelle].classList.toggle("spalte-am-zug", amZug);
        }
      }
    }
    bandSetzen((zustand && !spielVoll) ? zustand.amZug : null, mitBewegung);

    // Kopfleiste (K22): „Rückgängig“ (Text und Sperre) und „Ergebnis“ werden
    // immer gesetzt. Nur der Text in #am-zug-text bleibt stehen, solange eine
    // Meldung läuft (K18: jede Meldung hat ihren eigenen Zeitgeber), damit sie
    // beim Verlassen des Felds (blur) sichtbar bleibt. Ein neuer Schritt
    // beendet die Meldung über meldungLoeschen() in nachSchritt().
    if (zustand) {
      var voll = S.istSpielVoll(zustand);
      if (!meldungLaedt()) {
        document.getElementById("am-zug-text").textContent = voll
          ? "Spiel beendet"
          : zustand.spieler[zustand.amZug].name + " ist am Zug";
      }
      document.getElementById("ergebnis").hidden = !voll;
      var ruegaengig = document.getElementById("ruegaengig");
      var schrittText = S.letzterSchrittText(zustand);
      ruegaengig.disabled = !schrittText;
      document.getElementById("ruegaengig-schritt").textContent = schrittText || "";
    }
    letzterZustand = zustand;
  }

  // ---------- Startseite: Spieler anlegen ----------
  var startseite = document.getElementById("startseite");
  var startZeilen = document.getElementById("start-zeilen");
  var startHinzufuegen = document.getElementById("start-hinzufuegen");
  var startLos = document.getElementById("start-los");
  var startDefekt = document.getElementById("start-defekt");
  var startNamen = [];   // Werte der Namensfelder, Reihenfolge = Spielreihenfolge

  function zeigeStartseite(namen, defektGemeldet) {
    startNamen = (namen || []).slice(0, 6);
    while (startNamen.length < 2) { startNamen.push(""); }
    startDefekt.hidden = !defektGemeldet;
    baueStartZeilen();
    startseite.hidden = false;
    document.getElementById("spiel").hidden = true;
  }

  // neuIndex: die eben hinzugefügte Zeile gleitet sanft herein.
  function baueStartZeilen(neuIndex) {
    startZeilen.textContent = "";
    startNamen.forEach(function (name, index) {
      var zeile = element("div", "start-zeile" + (index === neuIndex ? " neu-zeile" : ""));

      var nummer = element("span", "start-nummer", String(index + 1));
      zeile.appendChild(nummer);

      // Namensfeld: mit dem Pencil per Scribble direkt beschreibbar.
      // Wichtig: kein user-select: none hier oder auf den Eltern.
      var feld = element("input", "start-name");
      feld.type = "text";
      feld.maxLength = 12;
      feld.setAttribute("autocapitalize", "words");
      feld.setAttribute("autocomplete", "off");
      feld.value = name;
      feld.placeholder = "Spieler " + (index + 1);
      feld.setAttribute("aria-label", "Name von Spieler " + (index + 1));
      feld.addEventListener("input", function () { startNamen[index] = feld.value; });
      zeile.appendChild(feld);

      var hoch = element("button", "start-verschieben", "▲");
      var runter = element("button", "start-verschieben", "▼");
      var entfernen = element("button", "start-entfernen", "Entfernen");
      hoch.type = runter.type = entfernen.type = "button";
      hoch.disabled = index === 0;
      runter.disabled = index === startNamen.length - 1;
      entfernen.disabled = startNamen.length <= 2;
      hoch.addEventListener("click", function () { verschiebe(index, -1); });
      runter.addEventListener("click", function () { verschiebe(index, 1); });
      entfernen.addEventListener("click", function () {
        if (startNamen.length > 2) {
          startNamen.splice(index, 1);
          baueStartZeilen();
        }
      });
      zeile.appendChild(hoch);
      zeile.appendChild(runter);
      zeile.appendChild(entfernen);
      startZeilen.appendChild(zeile);
    });
    startHinzufuegen.disabled = startNamen.length >= 6;
  }

  function verschiebe(index, richtung) {
    var ziel = index + richtung;
    if (ziel < 0 || ziel >= startNamen.length) { return; }
    var vertausch = startNamen[index];
    startNamen[index] = startNamen[ziel];
    startNamen[ziel] = vertausch;
    baueStartZeilen();
  }

  startHinzufuegen.addEventListener("click", function () {
    if (startNamen.length < 6) {
      startNamen.push("");
      baueStartZeilen(startNamen.length - 1);
    }
  });

  startLos.addEventListener("click", function () {
    zustand = S.neuesSpiel(startNamen);
    warVollGemerkt = S.istSpielVoll(zustand);   // K21
    startseite.hidden = true;
    document.getElementById("spiel").hidden = false;
    nachSchritt();
  });

  // ---------- Auswahl über dem Blatt ----------
  var auswahl = document.getElementById("auswahl");
  var kopf = document.getElementById("auswahl-kopf");
  var hinweis = document.getElementById("auswahl-hinweis");
  var weitererHinweis = document.getElementById("auswahl-weiterer");
  var koerper = document.getElementById("auswahl-koerper");
  var aktionen = document.getElementById("auswahl-aktionen");

  var aktuell = null;   // { spielerIndex, feld }

  function schliessen() {
    aktuell = null;
    auswahl.hidden = true;
  }

  auswahl.addEventListener("pointerup", function (e) {
    if (e.target === auswahl) { schliessen(); }
  });
  keinDurchklicken(auswahl);

  function oeffneAuswahl(spielerIndex, feld) {
    aktuell = { spielerIndex: spielerIndex, feld: feld };
    var blatt = zustand.spieler[spielerIndex].blatt;
    var wert = blatt[feld];
    var gefuellt = !(wert === null || wert === undefined);
    kopf.textContent = zustand.spieler[spielerIndex].name + " – " + feldAnzeigeName(feld);
    koerper.textContent = "";
    weitererHinweis.hidden = true;

    // Oben im Auswahlkopf: Hinweis je nach Lage (Auftrag B und C).
    if (gefuellt) {
      hinweis.hidden = false;
      hinweis.textContent = (wert === 0 ? "Bisher: gestrichen." : "Bisher: " + wert + ". Ein neuer Wert ersetzt ihn.");
    } else if (spielerIndex !== zustand.amZug) {
      hinweis.hidden = false;
      hinweis.textContent = "Achtung: " + zustand.spieler[zustand.amZug].name + " ist am Zug.";
    } else {
      hinweis.hidden = true;
    }

    // --- Weg a: Punkte wählen (große Knöpfe, ohne 0) ---
    var werte = K.erlaubteWerte(feld).filter(function (w) { return w !== 0; });
    var rasterPunkte = element("div", "punkte-raster");
    werte.forEach(function (punkt) {
      var knopfP = element("button", "punkte-knopf", String(punkt));
      knopfP.type = "button";
      knopfP.addEventListener("pointerup", function () {
        S.eintragen(zustand, spielerIndex, feld, punkt);
        nachSchritt();
        schliessen();
      });
      rasterPunkte.appendChild(knopfP);
    });
    koerper.appendChild(rasterPunkte);

    // --- Weg b: Wurf eingeben ---
    koerper.appendChild(element("div", "unterueberschrift", "oder Wurf eingeben:"));

    var wuerfel = [null, null, null, null, null];
    var wuerfelZeile = element("div", "wurf-zeile");
    var ergebnisZeile = element("div", "wurf-ergebnis");
    var eintragKnopf = element("button", "eintrag-knopf", "Eintragen");
    eintragKnopf.type = "button";
    eintragKnopf.disabled = true;

    function wurfAktualisieren() {
      var vollstaendig = wuerfel.every(function (w) { return w !== null; });
      eintragKnopf.disabled = !vollstaendig;
      ergebnisZeile.textContent = "";
      ergebnisZeile.classList.remove("passt-nicht");
      weitererHinweis.hidden = true;
      if (!vollstaendig) { return; }
      var punkte = K.punkteFuerWurf(feld, wuerfel, blatt);
      if (punkte === 0) {
        ergebnisZeile.textContent = "passt nicht, würde gestrichen";
        ergebnisZeile.classList.add("passt-nicht");
      } else {
        ergebnisZeile.textContent = "Ergebnis: " + punkte + " Punkte";
      }
      if (K.istWeitererKniffel(wuerfel, blatt)) {
        weitererHinweis.hidden = false;
      }
    }

    // Jeder Würfel zeigt seine Augen; Antippen zählt 1 bis 6 weiter.
    // Die Zahl steht unsichtbar im Knopf (zum Vorlesen).
    wuerfel.forEach(function (_, i) {
      var knopfW = element("button", "wuerfel-knopf");
      knopfW.type = "button";
      knopfW.setAttribute("aria-label", "Würfel " + (i + 1) + ", noch offen");
      var zahlW = element("span", "wuerfel-zahl", "?");
      knopfW.appendChild(zahlW);
      knopfW.appendChild(element("span", "wuerfel-offen", "?"));
      knopfW.addEventListener("pointerup", function () {
        wuerfel[i] = (wuerfel[i] === null) ? 1 : (wuerfel[i] % 6) + 1;
        knopfW.textContent = "";
        zahlW.textContent = String(wuerfel[i]);
        knopfW.appendChild(zahlW);
        knopfW.appendChild(augenBild(wuerfel[i], false));
        knopfW.classList.add("gesetzt");
        knopfW.setAttribute("aria-label", "Würfel " + (i + 1) + ": " + wuerfel[i]);
        neuAnimieren(knopfW, "pop");
        wurfAktualisieren();
      });
      wuerfelZeile.appendChild(knopfW);
    });
    koerper.appendChild(wuerfelZeile);
    koerper.appendChild(ergebnisZeile);
    koerper.appendChild(eintragKnopf);

    eintragKnopf.addEventListener("pointerup", function () {
      if (eintragKnopf.disabled) { return; }
      S.wurfEintragen(zustand, spielerIndex, feld, wuerfel);
      nachSchritt();
      schliessen();
    });

    // --- Untere Aktionsreihe ---
    aktionen.textContent = "";
    var streichen = element("button", null, "Streichen");
    var leeren = element("button", null, "Leeren");
    var abbrechen = element("button", null, "Abbrechen");
    streichen.type = leeren.type = abbrechen.type = "button";
    streichen.addEventListener("pointerup", function () {
      S.streichen(zustand, spielerIndex, feld);
      nachSchritt();
      schliessen();
    });
    leeren.disabled = !gefuellt;
    leeren.addEventListener("pointerup", function () {
      S.leeren(zustand, spielerIndex, feld);
      nachSchritt();
      schliessen();
    });
    abbrechen.addEventListener("pointerup", schliessen);
    aktionen.appendChild(streichen);
    aktionen.appendChild(leeren);
    aktionen.appendChild(abbrechen);

    // Vorher sagen, dass Kniffel leer/gestrichen die weiteren Kniffel auf 0 setzt.
    if (feld === "kniffel" && (blatt.extraKniffel || 0) > 0) {
      hinweis.hidden = false;
      hinweis.textContent += (hinweis.textContent ? " " : "") + "Weitere Kniffel werden dann auf 0 gesetzt.";
    }

    auswahl.hidden = false;
  }

  // Karte von selbst öffnen, sobald ein Schritt das Spiel voll macht.
  // Gemerkt wird der Stand VOR dem Schritt: der Schritt selbst füllt das
  // Blatt, deshalb darf warVoll nicht erst in nachSchritt berechnet werden.
  var warVollGemerkt = false;
  var archivGemerkt = true;   // Ergebnis des letzten archivMerken

  function nachSchritt() {
    meldungLoeschen();   // K22: jeder Schritt beendet eine laufende Meldung
    var jetztVoll = zustand ? S.istSpielVoll(zustand) : false;
    aktualisieren();
    speicherMoglich = S.speichere(zustand, schluessel);
    document.getElementById("speicher-hinweis").hidden = speicherMoglich;
    // Beendete Spiele unter „Frühere Spiele“ merken (Auftrag 3e).
    archivGemerkt = S.archivMerken(zustand, schluessel);
    if (!warVollGemerkt && jetztVoll) {
      siegerOeffnen(true);
      konfettiStarten();
    }
    warVollGemerkt = jetztVoll;
  }

  // ---------- Siegerkarte und Konfetti (Auftrag 3c) ----------
  var sieger = document.getElementById("sieger");
  var siegerGruss = document.getElementById("sieger-gruss");
  var siegerPunkte = document.getElementById("sieger-punkte");
  var siegerRang = document.getElementById("sieger-rang");

  function siegerSchliessen() {
    sieger.hidden = true;
  }

  // Weihnachtsmütze auch auf dem Pokal (fester Text aus dieser Datei).
  var pokalMuetze = document.getElementById("pokal-muetze");
  pokalMuetze.innerHTML = MUETZE_SVG;
  var siegerZaehlLauf = null;

  // mitBewegung: die Karte öffnet sich von selbst am Spielende; dann zählt die
  // große Zahl von 0 hoch. Über „Ergebnis“ steht sie gleich fertig da.
  function siegerOeffnen(mitBewegung) {
    var rang = K.rangfolge(zustand.spieler);
    var siegerNamen = rang.filter(function (r) { return r.platz === 1; })
      .map(function (r) { return r.name; });
    var gleichstand = siegerNamen.length > 1;
    var punkte = rang.length ? rang[0].punkte : 0;

    // Erste Zeile kommt aus der reinen Funktion Spiel.glueckwunsch.
    siegerGruss.textContent = S.glueckwunsch(siegerNamen);
    siegerPunkte.textContent = "";
    var zahl = element("span", null, String(punkte));
    zahl.id = "sieger-zahl";
    siegerPunkte.appendChild(zahl);
    siegerPunkte.appendChild(document.createTextNode(gleichstand
      ? (siegerNamen.length === 2 ? "Punkte für beide" : "Punkte für jeden")
      : "Punkte"));

    // Rangfolge aller Spieler: je Zeile Platz (Medaille für 1 bis 3), Name und Punkte.
    siegerRang.textContent = "";
    rang.forEach(function (r) {
      var zeile = element("div", "sieger-zeile platz-" + r.platz);
      zeile.appendChild(element("span", "sieger-platz", String(r.platz)));
      zeile.appendChild(element("span", "sieger-name", r.name));
      zeile.appendChild(element("span", "sieger-wert", r.punkte + " Punkte"));
      siegerRang.appendChild(zeile);
    });
    document.getElementById("sieger-gemerkt").hidden = !archivGemerkt;
    pokalMuetze.hidden = !S.istWeihnachtszeit(new Date());

    sieger.hidden = false;

    if (siegerZaehlLauf) { window.cancelAnimationFrame(siegerZaehlLauf); siegerZaehlLauf = null; }
    if (mitBewegung && bewegungErlaubt() && punkte > 0) {
      var start = null;
      var verzoegerung = 250;
      var dauer = 1100;
      zahl.textContent = "0";
      var schritt = function (zeit) {
        if (start === null) { start = zeit; }
        var anteil = Math.max(0, Math.min(1, (zeit - start - verzoegerung) / dauer));
        zahl.textContent = String(Math.round(punkte * (1 - Math.pow(1 - anteil, 3))));
        siegerZaehlLauf = anteil < 1 ? window.requestAnimationFrame(schritt) : null;
      };
      siegerZaehlLauf = window.requestAnimationFrame(schritt);
    }
  }

  // ---------- Fliegende Teilchen: Konfetti und Würfelfeuerwerk (Auftrag 4) ----------
  // Ein gemeinsames canvas über der Seite (pointer-events: none), gestochen
  // scharf mit devicePixelRatio. Bewegung nach Zeit, nicht nach Bildern, damit
  // es auf 60- und 120-Hz-Bildschirmen gleich schnell fällt. Das canvas
  // verschwindet, sobald nichts mehr fliegt. Bei „Bewegung reduzieren“ nichts.
  var funken = { flaeche: null, stift: null, teile: [], laeuft: false, zuletzt: null, dpr: 1, b: 0, h: 0 };
  var FARBEN = ["#3d6b52", "#e3b23c", "#cf3a43", "#6aa6d8", "#f4f1ea", "#8cc6a2"];

  function funkenFlaeche() {
    if (!funken.flaeche) {
      var flaeche = document.createElement("canvas");
      flaeche.id = "konfetti";
      flaeche.setAttribute("aria-hidden", "true");
      document.body.appendChild(flaeche);
      funken.flaeche = flaeche;
      funken.stift = flaeche.getContext("2d");
    }
    var dpr = Math.min(window.devicePixelRatio || 1, 3);
    var b = window.innerWidth;
    var h = window.innerHeight;
    if (funken.b !== b || funken.h !== h || funken.dpr !== dpr) {
      funken.flaeche.width = Math.round(b * dpr);
      funken.flaeche.height = Math.round(h * dpr);
      funken.b = b;
      funken.h = h;
      funken.dpr = dpr;
    }
  }

  function zufall(von, bis) { return von + Math.random() * (bis - von); }

  function rundesRechteck(stift, x, y, b, h, r) {
    stift.beginPath();
    stift.moveTo(x + r, y);
    stift.arcTo(x + b, y, x + b, y + h, r);
    stift.arcTo(x + b, y + h, x, y + h, r);
    stift.arcTo(x, y + h, x, y, r);
    stift.arcTo(x, y, x + b, y, r);
    stift.closePath();
  }

  function zeichneTeil(stift, t, deckkraft) {
    var g = t.groesse;
    stift.save();
    stift.globalAlpha = deckkraft;
    stift.translate(t.x, t.y);
    stift.rotate(t.drehung);
    if (t.form === "streifen") {
      // Konfetti-Streifen, der sich beim Fallen dreht (scaleY wie ein Blatt Papier)
      stift.scale(1, Math.cos(t.alter * t.flattern));
      stift.fillStyle = t.farbe;
      stift.fillRect(-g / 2, -g / 4, g, g / 2);
    } else if (t.form === "punkt") {
      stift.fillStyle = t.farbe;
      stift.beginPath();
      stift.arc(0, 0, g / 2, 0, Math.PI * 2);
      stift.fill();
    } else if (t.form === "stern") {
      stift.fillStyle = t.farbe;
      stift.beginPath();
      for (var s = 0; s < 10; s++) {
        var r = s % 2 === 0 ? g / 2 : g / 4.6;
        var w = -Math.PI / 2 + s * Math.PI / 5;
        if (s === 0) { stift.moveTo(Math.cos(w) * r, Math.sin(w) * r); }
        else { stift.lineTo(Math.cos(w) * r, Math.sin(w) * r); }
      }
      stift.closePath();
      stift.fill();
    } else {
      // Kleiner Würfel mit Augen
      rundesRechteck(stift, -g / 2, -g / 2, g, g, g * 0.22);
      stift.fillStyle = "#ffffff";
      stift.fill();
      stift.lineWidth = Math.max(1, g / 14);
      stift.strokeStyle = "rgba(40, 50, 40, 0.28)";
      stift.stroke();
      stift.fillStyle = "#2e5440";
      (AUGEN[t.augen] || []).forEach(function (p) {
        stift.beginPath();
        stift.arc(-g / 2 + p[0] * g, -g / 2 + p[1] * g, g * 0.095, 0, Math.PI * 2);
        stift.fill();
      });
    }
    stift.restore();
  }

  function funkenBild(zeit) {
    var stift = funken.stift;
    if (!stift) { funken.laeuft = false; return; }
    if (funken.zuletzt === null) { funken.zuletzt = zeit; }
    var dt = Math.min(0.05, Math.max(0, (zeit - funken.zuletzt) / 1000));
    funken.zuletzt = zeit;
    stift.setTransform(funken.dpr, 0, 0, funken.dpr, 0, 0);
    stift.clearRect(0, 0, funken.b, funken.h);
    funken.teile = funken.teile.filter(function (t) {
      t.alter += dt;
      if (t.alter >= t.leben) { return false; }
      t.vy += t.schwere * dt;
      t.vx *= Math.pow(t.bremse, dt);
      t.vy *= Math.pow(t.bremse, dt);
      t.x += (t.vx + Math.sin(t.alter * t.wackelTempo + t.phase) * t.wackel) * dt;
      t.y += t.vy * dt;
      t.drehung += t.dreh * dt;
      if (t.y > funken.h + 60) { return false; }
      var rest = t.leben - t.alter;
      zeichneTeil(stift, t, rest < t.ausblenden ? rest / t.ausblenden : 1);
      return true;
    });
    if (funken.teile.length) {
      window.requestAnimationFrame(funkenBild);
    } else {
      funken.laeuft = false;
      if (funken.flaeche && funken.flaeche.parentNode) { funken.flaeche.parentNode.removeChild(funken.flaeche); }
      funken.flaeche = null;
      funken.stift = null;
      funken.b = funken.h = 0;
    }
  }

  function funkenStarten(neue) {
    if (!bewegungErlaubt() || !neue.length) { return; }
    funkenFlaeche();
    funken.teile = funken.teile.concat(neue);
    if (!funken.laeuft) {
      funken.laeuft = true;
      funken.zuletzt = null;
      window.requestAnimationFrame(funkenBild);
    }
  }

  function teil(merkmale) {
    var t = {
      x: 0, y: 0, vx: 0, vy: 0, schwere: 0, bremse: 1, wackel: 0, wackelTempo: 3,
      phase: Math.random() * Math.PI * 2, drehung: Math.random() * Math.PI * 2,
      dreh: zufall(-6, 6), flattern: zufall(4, 9), alter: 0, leben: 1, ausblenden: 0.4,
      groesse: 10, form: "punkt", farbe: FARBEN[0], augen: 1 + Math.floor(Math.random() * 6)
    };
    Object.keys(merkmale).forEach(function (k) { t[k] = merkmale[k]; });
    return t;
  }

  // Würfelfeuerwerk beim Kniffel: kleine Würfel und Punkte springen aus dem Feld.
  function kniffelFeuerwerk(el, staerke) {
    if (!bewegungErlaubt()) { return; }
    var m = mitteVon(el);
    var neue = [];
    var anzahl = Math.round(26 * staerke);
    for (var i = 0; i < anzahl; i++) {
      var winkel = zufall(-Math.PI * 0.95, -Math.PI * 0.05);
      var tempo = zufall(260, 620);
      var wuerfel = i % 2 === 0;
      neue.push(teil({
        x: m.x + zufall(-10, 10), y: m.y + zufall(-6, 6),
        vx: Math.cos(winkel) * tempo, vy: Math.sin(winkel) * tempo,
        schwere: 1300, bremse: 0.55, leben: zufall(0.9, 1.4), ausblenden: 0.45,
        groesse: wuerfel ? zufall(13, 19) : zufall(6, 10),
        form: wuerfel ? "wuerfel" : "punkt",
        farbe: FARBEN[i % FARBEN.length], dreh: zufall(-9, 9)
      }));
    }
    funkenStarten(neue);
  }

  // Goldene Sterne, wenn der Bonus erreicht ist.
  function bonusFunkeln(el) {
    if (!bewegungErlaubt()) { return; }
    var m = mitteVon(el);
    var neue = [];
    for (var i = 0; i < 12; i++) {
      var winkel = (i / 12) * Math.PI * 2 + zufall(-0.2, 0.2);
      var tempo = zufall(110, 240);
      neue.push(teil({
        x: m.x, y: m.y, vx: Math.cos(winkel) * tempo, vy: Math.sin(winkel) * tempo - 40,
        schwere: 260, bremse: 0.3, leben: zufall(0.7, 1.0), ausblenden: 0.35,
        groesse: zufall(9, 14), form: "stern", farbe: i % 3 === 0 ? "#fff1b8" : "#e3b23c",
        dreh: zufall(-4, 4)
      }));
    }
    funkenStarten(neue);
  }

  // Konfetti zum Sieg: etwa 3 Sekunden Regen aus Streifen, Punkten und kleinen
  // Würfeln, nur wenn die Karte sich selbst öffnet.
  function konfettiStarten() {
    if (!bewegungErlaubt()) { return; }
    funkenFlaeche();
    var b = funken.b;
    var h = funken.h;
    var neue = [];
    for (var i = 0; i < 170; i++) {
      var art = i % 7 === 0 ? "wuerfel" : (i % 3 === 0 ? "punkt" : "streifen");
      neue.push(teil({
        x: zufall(0, b), y: zufall(-h * 0.7, -12),
        vx: zufall(-40, 40), vy: zufall(140, 300),
        schwere: 70, bremse: 0.92, wackel: zufall(20, 60), wackelTempo: zufall(1.5, 3.5),
        leben: zufall(3.0, 3.6), ausblenden: 0.7,
        groesse: art === "wuerfel" ? zufall(12, 17) : (art === "punkt" ? zufall(6, 10) : zufall(9, 15)),
        form: art, farbe: FARBEN[i % FARBEN.length]
      }));
    }
    funkenStarten(neue);
  }

  // „Ergebnis“ öffnet die Karte wieder, ohne Konfetti.
  document.getElementById("ergebnis").addEventListener("pointerup", function () {
    siegerOeffnen();
  });

  // Tippen daneben schließt die Karte.
  sieger.addEventListener("pointerup", function (e) {
    if (e.target === sieger) { siegerSchliessen(); }
  });
  keinDurchklicken(sieger);
  document.getElementById("sieger-blatt").addEventListener("pointerup", siegerSchliessen);
  document.getElementById("sieger-neu").addEventListener("pointerup", function () {
    siegerSchliessen();
    document.getElementById("neues-spiel").dispatchEvent(new Event("pointerup"));
  });

  // ---------- Rückgängig ----------
  document.getElementById("ruegaengig").addEventListener("pointerup", function () {
    if (S.ruegaengig(zustand)) { nachSchritt(); }
  });

  // ---------- Neues Spiel (Auswahl über dem Blatt) ----------
  var neu = document.getElementById("neu");
  var neuVerlust = document.getElementById("neu-verlust");

  document.getElementById("neues-spiel").addEventListener("pointerup", function () {
    neuVerlust.hidden = S.istSpielVoll(zustand);
    document.getElementById("neu-gemerkt").hidden = !(S.istSpielVoll(zustand) && archivGemerkt);
    neu.hidden = false;
  });
  document.getElementById("neu-gleich").addEventListener("pointerup", function () {
    var namen = zustand.spieler.map(function (s) { return s.name; });
    zustand = S.neuesSpiel(namen);
    warVollGemerkt = S.istSpielVoll(zustand);   // K21
    neu.hidden = true;
    nachSchritt();
  });
  document.getElementById("neu-aendern").addEventListener("pointerup", function () {
    neu.hidden = true;
    // Vorbelegt mit den Namen des laufenden Spiels.
    zeigeStartseite(zustand.spieler.map(function (s) { return s.name; }), false);
  });
  document.getElementById("neu-abbrechen").addEventListener("pointerup", function () {
    neu.hidden = true;
  });
  neu.addEventListener("pointerup", function (e) {
    if (e.target === neu) { neu.hidden = true; }
  });
  keinDurchklicken(neu);

  // ---------- Frühere Spiele und Sicherung als Datei (Auftrag 3e) ----------
  var archiv = document.getElementById("archiv");
  var archivListe = document.getElementById("archiv-liste");
  var archivStatusFeld = document.getElementById("archiv-status");
  var archivDatei = document.getElementById("archiv-datei");
  var archivSichernKnopf = document.getElementById("archiv-sichern");

  function archivStatus(text) {
    archivStatusFeld.textContent = text || "";
    archivStatusFeld.hidden = !text;
  }

  // „Sonntag, 20. Dezember 2026 um 23:47“
  function datumText(iso) {
    var datum = new Date(iso);
    try {
      return datum.toLocaleString("de-DE", {
        weekday: "long", day: "numeric", month: "long", year: "numeric",
        hour: "2-digit", minute: "2-digit"
      });
    } catch (fehler) {
      return datum.toLocaleString();
    }
  }

  function spieleText(anzahl) {
    return anzahl === 1 ? "einem Spiel" : anzahl + " Spielen";
  }

  // Liste neu aufbauen: je Spiel Datum und die Spieler nach Platz mit Punkten.
  // Namen kommen aus dem Speicher oder einer Datei: nur als textContent.
  function archivZeigen() {
    var gelesen = S.archivLesen(schluessel);
    var spiele = gelesen.spiele;
    archivListe.textContent = "";
    if (gelesen.status === "defekt") {
      archivStatus("Die früheren Spiele ließen sich nicht lesen. Mit „Sicherung laden“ holst du sie aus einer Sicherung zurück.");
    } else if (gelesen.status === "kein-zugriff") {
      archivStatus("Speichern ist hier nicht möglich, darum gibt es keine früheren Spiele.");
    }
    if (!spiele.length) {
      archivListe.appendChild(element("div", "archiv-leer",
        "Noch keine beendeten Spiele. Ein Spiel steht hier, sobald alle Felder ausgefüllt sind."));
    }
    spiele.forEach(function (eintrag) {
      var karte = element("div", "archiv-eintrag");
      karte.appendChild(element("div", "archiv-datum", datumText(eintrag.ende)));
      var zeile = element("div", "archiv-spieler");
      K.rangfolge(eintrag.spieler).forEach(function (r) {
        var teil = element("span", r.platz === 1 ? "archiv-name archiv-sieger" : "archiv-name");
        teil.appendChild(element("span", "archiv-platz", r.platz + "."));
        teil.appendChild(document.createTextNode(" " + r.name + " "));
        teil.appendChild(element("span", "archiv-punkte", String(r.punkte)));
        zeile.appendChild(teil);
      });
      karte.appendChild(zeile);
      archivListe.appendChild(karte);
    });
    archivSichernKnopf.disabled = spiele.length === 0;
  }

  function archivOeffnen() {
    archivStatus("");
    archivZeigen();
    archiv.hidden = false;
  }

  function archivSchliessen() {
    archiv.hidden = true;
  }

  // Datei zum Teilen: erst als JSON, sonst als Text. Manche Browser teilen
  // nur bestimmte Dateiarten; null, wenn Teilen gar nicht geht.
  function dateiZumTeilen(text, name) {
    var arten = ["application/json", "text/plain"];
    for (var i = 0; i < arten.length; i++) {
      try {
        var datei = new File([text], name, { type: arten[i] });
        if (navigator.canShare && navigator.canShare({ files: [datei] })) { return datei; }
      } catch (fehler) { /* File oder canShare fehlt */ }
    }
    return null;
  }

  // Ohne Teilen: als Datei herunterladen.
  function herunterladen(text, name) {
    var adresse = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    var verweis = document.createElement("a");
    verweis.href = adresse;
    verweis.download = name;
    verweis.className = "unsichtbar";
    document.body.appendChild(verweis);
    verweis.click();
    document.body.removeChild(verweis);
    setTimeout(function () { URL.revokeObjectURL(adresse); }, 30000);
  }

  // „Spiele sichern“: auf dem iPad über das Teilen-Menü („In Dateien sichern“),
  // sonst als Download. Muss im Klick selbst starten, sonst verweigert der
  // Browser das Teilen.
  archivSichernKnopf.addEventListener("click", function () {
    var spiele = S.archivLesen(schluessel).spiele;
    if (!spiele.length) {
      archivStatus("Noch keine beendeten Spiele zum Sichern.");
      return;
    }
    var jetzt = new Date();
    var text = S.sicherungText(spiele, jetzt);
    var name = S.sicherungDateiname(jetzt);
    var datei = dateiZumTeilen(text, name);
    if (datei && navigator.share) {
      navigator.share({ files: [datei], title: "Kniffel-Sicherung" }).then(function () {
        archivStatus("Sicherung mit " + spieleText(spiele.length) + " erstellt.");
      }, function (fehler) {
        if (fehler && fehler.name === "AbortError") {
          archivStatus("Sichern abgebrochen.");
          return;
        }
        herunterladen(text, name);
        archivStatus("Sicherung mit " + spieleText(spiele.length) + " wird heruntergeladen: " + name);
      });
      return;
    }
    herunterladen(text, name);
    archivStatus("Sicherung mit " + spieleText(spiele.length) + " wird heruntergeladen: " + name);
  });

  // „Sicherung laden“: Datei wählen, prüfen, fehlende Spiele übernehmen.
  document.getElementById("archiv-laden").addEventListener("click", function () {
    archivDatei.value = "";
    archivDatei.click();
  });

  function ladenText(neuZahl, schonDa) {
    var text = neuZahl === 0 ? "Keine neuen Spiele"
      : (neuZahl === 1 ? "1 Spiel übernommen" : neuZahl + " Spiele übernommen");
    if (!schonDa) { return text + "."; }
    return text + ", " + (schonDa === 1 ? "1 war schon da." : schonDa + " waren schon da.");
  }

  archivDatei.addEventListener("change", function () {
    var datei = archivDatei.files && archivDatei.files[0];
    if (!datei) { return; }
    if (datei.size > 5 * 1024 * 1024) {
      archivStatus("Diese Datei ist zu groß für eine Kniffel-Sicherung.");
      return;
    }
    var leser = new FileReader();
    leser.onload = function () {
      var gelesen = S.sicherungLesen(leser.result);
      if (gelesen.status !== "ok") {
        archivStatus("Diese Datei ist keine Kniffel-Sicherung.");
        return;
      }
      var zusammen = S.archivZusammenfuehren(S.archivLesen(schluessel).spiele, gelesen.spiele);
      if (zusammen.neu > 0 && !S.archivSpeichern(schluessel, zusammen.spiele)) {
        archivStatus("Speichern nicht möglich. Die Spiele wurden nicht übernommen.");
        return;
      }
      archivZeigen();
      archivStatus(ladenText(zusammen.neu, zusammen.schonDa));
    };
    leser.onerror = function () {
      archivStatus("Die Datei ließ sich nicht lesen.");
    };
    leser.readAsText(datei);
  });

  document.getElementById("fruehere").addEventListener("click", archivOeffnen);
  document.getElementById("start-fruehere").addEventListener("click", archivOeffnen);
  document.getElementById("archiv-schliessen").addEventListener("click", archivSchliessen);
  // Tippen daneben schließt.
  archiv.addEventListener("pointerup", function (e) {
    if (e.target === archiv) { archivSchliessen(); }
  });
  keinDurchklicken(archiv, true);   // die Knöpfe darin hören auf click

  // ---------- Start: gespeichertes Spiel fortsetzen oder Startseite ----------
  (function () {
    var ergebnis;
    if (pruefzahl) {
      // Prüfhilfe: eigenes Spiel, nie das echte Familienspiel.
      var namen = [];
      for (var i = 0; i < pruefzahl; i++) { namen.push("Spieler " + (i + 1)); }
      zustand = S.neuesSpiel(namen);
      warVollGemerkt = S.istSpielVoll(zustand);   // K21
      if (pruefFastvollAn) {
        // Alle Blätter füllen; nur bei Spieler N bleibt chance leer.
        for (var p = 0; p < pruefzahl; p++) {
          zustand.spieler[p].blatt = pruefBlatt(p);
        }
        zustand.spieler[pruefzahl - 1].blatt.chance = null;
        zustand.amZug = pruefzahl - 1;
      }
      warVollGemerkt = S.istSpielVoll(zustand);   // K21: nach dem Füllen der Prüfhilfe
      document.getElementById("spiel").hidden = false;
      nachSchritt();
      return;
    }
    ergebnis = S.lade(schluessel);
    if (ergebnis.status === "ok") {
      zustand = ergebnis.zustand;
      warVollGemerkt = S.istSpielVoll(zustand);   // K21: geladenes Spiel ist schon gemerkt
      // Ein Spiel, das schon vor Auftrag 3e zu Ende war, kommt jetzt ins Archiv.
      archivGemerkt = S.archivMerken(zustand, schluessel);
      document.getElementById("spiel").hidden = false;
      aktualisieren();
      return;
    }
    if (ergebnis.status === "kein-zugriff") {
      // localStorage gar nicht nutzbar: Spiel starten, Speicher-Hinweis kommt nach dem ersten Schritt.
      speicherMoglich = false;
      document.getElementById("speicher-hinweis").hidden = false;
    }
    // Startseite, vorbelegt mit den Namen des letzten Spiels.
    var letzteNamen = [];
    if (ergebnis.status === "defekt") {
      startDefekt.hidden = false;
    }
    zeigeStartseite(letzteNamen, ergebnis.status === "defekt");
  })();

  // ---------- Ohne Internet: Service Worker (Auftrag 4) ----------
  // Legt beim ersten Öffnen alle Dateien des Blatts im Gerät ab (sw.js), danach
  // startet es auch unterwegs ohne Netz. Nur auf einer echten https-Seite (oder
  // localhost zum Prüfen) und nicht in einem fremden Rahmen wie der Testversion.
  if ("serviceWorker" in navigator && window.isSecureContext && window.self === window.top &&
      /^https?:$/.test(window.location.protocol)) {
    // Kam diese Seite schon aus der Ablage? Dann ist es nicht der allererste
    // Start, und es lohnt sich, nach einer neuen Fassung zu sehen. Beim
    // allerersten Start wird gerade erst installiert; ein update() mitten in
    // die Installation hinein hält in Chrome die weiteren Anmeldungen auf.
    var ausDerAblage = !!navigator.serviceWorker.controller;
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js").then(function (anmeldung) {
        // Bei jedem Start mit Netz nachsehen, ob es eine neue Fassung gibt.
        // Ohne Netz schlägt das still fehl, das Blatt kommt dann aus der Ablage.
        if (ausDerAblage && anmeldung && anmeldung.update) {
          anmeldung.update().catch(function () {});
        }
      }).catch(function () {
        /* ohne Service Worker läuft das Blatt wie bisher, nur nicht offline */
      });
    });
  }
})();
