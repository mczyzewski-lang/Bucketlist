// Talia kart do wyboru. key jest stały: po nim rozpoznajemy, co ktoś już ma na liście.
window.BL_DREAMS = [
  { key: "zorza", title: "Spać w Norwegii pod szklaną kopułą i oglądać zorzę polarną", cat: "natura" },
  { key: "balon", title: "Polecieć balonem o wschodzie słońca", cat: "przezycia" },
  { key: "tango", title: "Pouczyć się tanga w Argentynie", cat: "umiejetnosci" },
  { key: "safari", title: "Pojechać na safari w Serengeti podczas wielkiej migracji", cat: "natura" },
  { key: "maraton", title: "Przebiec maraton", cat: "adrenalina" },
  { key: "amalfi", title: "Przejechać kabrioletem wybrzeże Amalfi", cat: "podroze" },
  { key: "rafa", title: "Nurkować na Wielkiej Rafie Koralowej", cat: "natura" },
  { key: "koncert", title: "Zobaczyć ulubiony zespół na wielkim stadionie", cat: "przezycia" },
  { key: "heliski", title: "Skoczyć z helikoptera na górę i zjechać freeride'owo na nartach", cat: "adrenalina" },
  { key: "kioto", title: "Zobaczyć kwitnące wiśnie w Kioto", cat: "podroze" },
  { key: "pianino", title: "Nauczyć się grać na pianinie", cat: "umiejetnosci" },
  { key: "machupicchu", title: "Wejść o wschodzie słońca na Machu Picchu", cat: "podroze" },
  { key: "spadochron", title: "Skoczyć ze spadochronem", cat: "adrenalina" },
  { key: "hotel", title: "Spędzić noc w ekskluzywnym hotelu w Alpach", cat: "przezycia" },
  { key: "bali", title: "Nauczyć się surfować na Bali", cat: "umiejetnosci" },
  { key: "islandia", title: "Objechać Islandię kamperem", cat: "podroze" },
  { key: "niseko", title: "Pojeździć w japońskim puchu w Niseko", cat: "narty" },
  { key: "antarktyda", title: "Popłynąć statkiem na Antarktydę", cat: "natura" },
  { key: "mercedes", title: "Pojechać klasycznym Mercedesem w Alpy na narty", cat: "podroze" },
  { key: "sierra", title: "Pojeździć na nartach w Sierra Nevada", cat: "narty" }
].map(d => Object.assign({ img: "img/" + d.key + ".jpg" }, d));
