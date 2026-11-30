# NenadAudio

Desktop aplikacija za Windows (Electron) koja uživo prikazuje šta se dešava sa zvukom na računaru.

## Šta prikazuje

- **Pregled**: podrazumevani izlaz i ulaz, nivo signala uživo (po kanalima, sa peak hold-om), jačina, format, i putanja signala od aplikacija preko Windows audio engine-a i APO efekata do hardvera.
- **Izlazi / Ulazi**: svi audio uređaji sa formatom (kHz, bit, kanali), vezom (HD Audio, USB, Bluetooth), tipom, APO lancem efekata i aplikacijama koje ih koriste. Možeš da promeniš podrazumevani uređaj i uređaj za komunikaciju, kao i jačinu i mute.
- **Aplikacije**: svaka audio sesija (Spotify, Discord, igre, sistemski zvuci...), na kom je uređaju, da li trenutno svira, njen nivo i jačina.
- **Softver i efekti**:
  - Equalizer APO: na kojim uređajima je instaliran, da li je stvarno učitan u `audiodg.exe` (traži administratorska prava), preamp, tabela filtera i grafik frekvencijskog odziva izračunat iz `config.txt`. Grafik se osvežava čim se konfiguracija promeni.
  - APO efekti po uređaju (Realtek, Windows, Dolby, Nahimic...), uz upozorenje kada kompozitni slot verovatno poništava jednostruki.
  - Pronađen audio softver (Realtek Audio Console, NVIDIA, Logitech G HUB, Discord, Corsair, Voicemeeter...): da li je instaliran i pokrenut, i na kom izlazu ili ulazu trenutno ima zvuk.

## Kako radi

Electron ne može sam da čita Windows Core Audio, pa uz aplikaciju ide mali C# program (`native/AudioHelper.cs`). On koristi `IMMDeviceEnumerator`, `IAudioMeterInformation`, `IAudioSessionManager2` i registar (MMDevices FxProperties, Equalizer APO) i šalje stanje kao JSON linije preko stdout-a. Kompajlira se sa `csc.exe` koji dolazi uz Windows (.NET Framework 4), pa nije potreban .NET SDK.

Da bi Windows prijavio nivo mikrofona, helper drži otvoren deljeni strim na ulazu, zbog čega Windows pokazuje da se mikrofon koristi. Zvuk se ne snima. Merenje ulaza se isključuje prekidačem na stranici Ulazi.

## Pokretanje

Potrebno: Windows 10/11 x64 i Node.js 20 ili noviji.

```bash
npm install
npm start          # kompajlira helper, kopira ikonice i pokreće aplikaciju
npm run dist       # pravi portable dist/NenadAudio-<verzija>.exe
```

Prečice: `Ctrl+1` do `Ctrl+5` za stranice.
