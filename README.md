# Můj život

Osobní přehled pro iPhone: peníze, investice a smlouvy. Adresa zůstává `/moje-finance/`.

## Spuštění

```bash
npm install
npm test
npm run dev
```

Aplikace běží na [http://127.0.0.1:43123/moje-finance/](http://127.0.0.1:43123/moje-finance/). Bez Supabase drží data v telefonu (localStorage) a začne ukázkovým listopadem, ať je hned vidět, jak vypadá.

Na iPhonu otevři stránku v Safari → Sdílet → Přidat na plochu. Jméno ikony je **Můj život**.

## Obrazovky

- **Přehled** — měsíční shrnutí, kruhový graf útrat podle kategorií, karta Co platím, karta Společné výdaje, zůstatky a skóre. Šipky u shrnutí přepínají měsíc.
- **Společné výdaje** — ve Více kalkulačka dílu podle čistých příjmů. U každé položky jde říct, kdo ji platí. Splátky dluhů jdou zaškrtnout. Výsledek ukáže vyrovnání.
- **Co platím** — ve Více dlaždice Domov, Auto, Předplatné, Rodina a pojištění a Ostatní. Klepnutí ukáže položky, jde je přidat, upravit i smazat.
- **Platby** — seznam plateb se znaménkem + u příchozích a − u odchozích. Nepřiřazené otevřeš nahoře.
- **Přiřadit** — jedna nepřiřazená platba a šest velkých kategorií. Jedno klepnutí ji zařadí a ukáže další. Rozdělit rozdělí částku mezi dvě kategorie. Plus přidá hotovost: částka a jedno klepnutí na kategorii.
- **Výplata** — „Kolik přišlo“ a čtyři řádky. Nejdřív pevné platby a život, pak kreditka, zbytek napůl do rezervy a investic, dokud rezerva nedosáhne cíle. Pak jde většina do investic. Částky a názvy kategorií jsou v Nastavení.

Klepnutí na platbu v seznamu ji otevře k úpravě nebo smazání. Šipky u měsíce přepínají měsíc.

## Supabase

Přihlášení je e-mail a heslo přes Supabase Auth, stejný účet jako docházka. Nové tabulky mají předponu `finance_` a každá řádka patří `auth.uid()`. Klient čte adresu a veřejný publishable key za běhu z `config.js` (vzor je `public/config.example.js`). Nasazená stránka používá `public/config.js` jen s adresou projektu a veřejným klíčem. Service role klíč do prohlížeče ani do gitu nepatří.

Migrace: `supabase/migrations/20261209080000_finance_ledger.sql`. Je jen přídavná. Nesahej na `public.user_data`.

`finance_import_transaction` smí volat jen `service_role`. `anon` a `authenticated` na ni execute nemají.

1. Spusť `supabase/migrations/20261209080000_finance_ledger.sql` na existujícím projektu. Nevytvářej tím druhý projekt a nesahej na docházku.
2. Pro lokální přepsání zkopíruj `public/config.example.js` na `public/config.js` a doplň adresu projektu a veřejný klíč. Do souboru nikdy nedávej service role klíč.
3. V aplikaci se přihlas e-mailem a heslem. Zapomenuté heslo pošle odkaz na `https://blahamartin89-dochazka.github.io/moje-finance/`. Ta adresa musí být v Supabase Redirect URLs, jinak e-mail otevře Site URL.

### Co migrace přidá

- `finance_transactions` — platby, `user_id` výchozí `auth.uid()`, `category` null znamená nepřiřazeno, `external_id` a `duplicate_of` pro pozdější import.
- `finance_settings` — rozpočet jednoho uživatele. Sloupec `shared_split` drží nastavení kalkulačky Společné výdaje.
- `finance_month_incomes` — výplata po měsících.
- `finance_import_transaction` — idempotentní zápis pro pozdější serverový import. Volá ji jen service role.

Řádek vidí a mění jen jeho vlastník. Ukázkové platby se do databáze nevkládají.

### Import

Později. Funkce už v databázi je, z prohlížeče ji zavolat nejde. Importer bude potřebovat service role klíč mimo telefon a v payloadu `user_id` přihlášeného uživatele. Stejné `external_id` vrátí původní řádek. Platba kartou a pozdější avízo se stejnou částkou, kartou a časem do 48 hodin se sloučí.

## Nasazení

Veřejná adresa je [https://blahamartin89-dochazka.github.io/moje-finance/](https://blahamartin89-dochazka.github.io/moje-finance/). Push do `main` spustí `.github/workflows/pages.yml`: `npm ci`, `npm run build`, upload `out/` a `actions/deploy-pages`. Build má `basePath` i `assetPrefix` `/moje-finance`.

`npm run build` udělá statickou složku `out/`. HTTPS je potřeba, aby šla přidat na plochu a fungoval service worker.

Adresa a anon key se berou z `config.js` při načtení stránky, ne z buildu.

Service worker ukládá stránku a při výpadku sítě ji pustí z cache. Data bez sítě zůstávají v localStorage a po připojení se dorovnají.

## Testy

```bash
npm test
```

Pokryté jsou oba vzory mailů z ČSOB, příchozí úhrada, sloučení duplicit, návrh výplaty a ukázkové součty.
