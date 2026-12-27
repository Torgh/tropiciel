# Współpraca

Dziękuję za pomoc! Zgłoszenia błędów i małe poprawki są mile widziane.

- **Błąd albo pomysł:** [otwórz zgłoszenie](https://github.com/Torgh/tropiciel/issues/new/choose).
- **Luka w zabezpieczeniach:** zgłoś ją prywatnie, patrz [SECURITY.md](SECURITY.md).
- **Mała poprawka:** od razu wyślij pull request.
- **Nowa funkcja albo większa zmiana:** najpierw otwórz zgłoszenie, żeby nie robić czegoś, co nie zostanie przyjęte.

## Przygotowanie

Potrzebujesz [Bun](https://bun.sh) i Node.js 20.9 lub nowszego.

```bash
bun install
export TROPICIEL_HOME=/tmp/tropiciel-dev
bun run demo     # dane testowe
bun run dev      # http://127.0.0.1:3100
```

`TROPICIEL_HOME` oddziela dane testowe od prawdziwych. W PowerShell ustawisz go przez
`$env:TROPICIEL_HOME = "$env:TEMP\tropiciel-dev"`.

`bun install` włącza też hooki z `.githooks`: zatrzymują commit i push, w których jest klucz lub hasło z `.env.local`.

Budowę projektu opisuje strona [Kod i testy](https://github.com/Torgh/tropiciel/wiki/Kod-i-testy) na wiki.

## Zanim otworzysz pull request

```bash
bun run check    # typy, lint, testy, build
```

- Jeden temat na pull request i opis, co zmienia się dla użytkownika.
- Nowe zachowanie wymaga testu. Poprawka błędu wymaga testu, który wcześniej nie przechodził.
- Zapytaj, zanim dodasz zależność.
- Nie dodawaj scraperów, które obchodzą blokady portali.
- Nie umieszczaj w repozytorium kluczy, CV, prawdziwych ofert ani e-maili, także na zrzutach ekranu.
- Kod napisany z pomocą AI jest w porządku, jeśli go znasz, rozumiesz i masz przetestowany.

Sprawdzenia dla pull requestów z zewnątrz ruszają po zgodzie opiekuna projektu i tylko opiekun je scala.

## Licencja

Wysyłając zmianę, zgadzasz się na jej publikację na licencji projektu, [AGPL-3.0-or-later](LICENSE).
