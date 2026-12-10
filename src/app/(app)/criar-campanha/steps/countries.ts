// ISO 3166-1 alpha-2 + Kosovo (XK): 250 countries, like the reference; pt-BR name via Intl and flag via emoji, alphabetically
const CODES = "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW";

// names from the reference's list where it differs from Intl; CD and CG with its labels, but each on the right country (the reference swaps them)
const REF: Record<string, string> = Object.fromEntries(
  "AM=Arménia|AX=Ilhas Åland|BA=Bósnia-Herzegovina|BF=Burkina Faso|BH=Bahrein|BJ=Benim|CD=República Democrática do Congo|CG=República Popular do Congo|CX=Ilha de Natal|CZ=Chéquia|DJ=Djibouti|EE=Estónia|FK=Ilhas Malvinas|GL=Gronelândia|GS=Geórgia do Sul e Ilhas Sandwich do Sul|HM=Ilha Heard e Ilhas McDonald|IR=Irão|KE=Quénia|KN=São Cristóvão e Neves|KW=Koweit|KY=Ilhas Caimão|LV=Letónia|MC=Mónaco|MG=Madagáscar|MK=Macedónia do Norte|MS=Monserrate|MU=Maurícia|MW=Maláui|NC=Nova Caledónia|PL=Polónia|PM=Saint Pierre e Miquelon|PS=Territórios palestinos|QA=Qatar|RO=Roménia|SC=Seychelles|SI=Eslovénia|SX=São Martinho|TF=Terras Austrais e Antárticas Francesas|TJ=Tajiquistão|TM=Turquemenistão|TT=Trindade e Tobago|UM=Ilhas Distantes dos EUA|VA=Santa Sé|VN=Vietname|XK=Kosovo|YE=Iémen"
    .split("|").map((p) => p.split("=")),
);

const regionNames = new Intl.DisplayNames(["pt-BR"], { type: "region" });
// letter A..Z becomes the matching "regional indicator" (🇦..🇿)
const flagOf = (code: string) => String.fromCodePoint(...[...code].map((c) => 0x1f1a5 + c.charCodeAt(0)));

export const COUNTRIES = CODES.split(" ")
  .map((code) => ({ code, name: REF[code] ?? regionNames.of(code) ?? code, flag: flagOf(code) }))
  .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
