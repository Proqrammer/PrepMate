/**
 * Stopword lists for the languages course materials are most often written in. They serve two
 * purposes: language detection (share of tokens that are stopwords of a language) and keyword
 * extraction (stopwords delimit candidate phrases and are ignored in similarity measures).
 */

const list = (s) => new Set(s.trim().split(/\s+/));

export const STOPWORDS = Object.freeze({
  en: list(`
    a about above across after afterwards again against all almost alone along already also although always am among
    amongst an and another any anyhow anyone anything anyway anywhere are around as at back be became because become
    becomes becoming been before beforehand behind being below beside besides between beyond both but by can cannot
    could did do does doing done down due during each either else elsewhere enough etc even ever every everyone
    everything everywhere except few for former formerly from further had has have having he hence her here hereby
    herein hers herself him himself his how however i ie if in indeed instead into is it its itself just least less
    let like ltd many may me meanwhile might mine more moreover most mostly much must my myself namely neither never
    nevertheless next no nobody none nor not nothing now nowhere of off often on once one only onto or other others
    otherwise our ours ourselves out over own per perhaps please quite rather re really same seem seemed seeming seems
    several she should since so some somehow someone something sometime sometimes somewhere still such than that the
    their theirs them themselves then thence there thereafter thereby therefore therein thereupon these they this
    those though through throughout thru thus to together too toward towards under until up upon us very via was we
    well were what whatever when whence whenever where whereafter whereas whereby wherein whereupon wherever whether
    which while whither who whoever whole whom whose why will with within without would yet you your yours yourself
    yourselves eg e.g i.e cf vs ok s t can't don't doesn't isn't aren't wasn't weren't won't wouldn't shouldn't it's
    that's there's they're we're you're i'm let's
  `),
  lt: list(`
    ir ar bet o kad kai jei jeigu nes tai šis ši šie šios tas ta tie tos jis ji jie jos aš tu mes jūs savo yra buvo bus
    būti gali galima turi turėti su be iš į ant prie per po už apie nuo iki tarp dėl kaip kur kas kuris kuri kurie
    kurios kodėl taip ne nei dar jau tik net labai daug mažai visi visos kiekvienas arba pat taip pat yra būtų todėl
    tačiau taigi pvz. pavyzdžiui vienas viena du dvi trys šio šios šiam šią to tos tą jo jos jų mūsų jūsų juos jas
  `),
  ru: list(`
    и в во не что он на я с со как а то все она так его но да ты к у же вы за бы по только ее мне было вот от меня еще
    нет о из ему теперь когда даже ну вдруг ли если уже или ни быть был него до вас нибудь опять уж вам ведь там потом
    себя ничего ей может они тут где есть надо ней для мы тебя их чем была сам чтоб без будто чего раз тоже себе под
    будет ж тогда кто этот того потому этого какой совсем ним здесь этом один почти мой тем чтобы нее сейчас были куда
    зачем всех никогда можно при наконец два об другой хоть после над больше тот через эти нас про всего них какая
    много разве три эту моя впрочем хорошо свою этой перед иногда лучше чуть том нельзя такой им более всегда конечно
    всю между это является также которые который которая которое
  `),
  uk: list(`
    і й та в у на з із зі до від для про по за що як це цей ця ці той та ті він вона воно вони ми ви я ти не ні так але
    або чи коли якщо бо тому також вже ще лише тільки дуже може можна є був була було були буде бути який яка яке які
    свій своє своя свої його її їх нас вас їм між через під над після перед без при
  `),
  tr: list(`
    acaba ama ancak aslında az bazı belki biri birkaç birşey biz bu çok çünkü da daha de defa diye eğer en gibi hem hep
    hepsi her hiç için ile ise kez ki kim mı mi mu mü nasıl ne neden nerde nerede nereye niçin niye o sanki şey siz şu
    tüm ve veya ya yani bir olarak olan olduğu olması olur oldu kadar sonra önce göre karşı arasında ayrıca diğer ise
    bunu bunun buna şunu onun ona onlar onları bunlar böyle şöyle değil var yok
  `),
  az: list(`
    və ilə amma lakin ancaq çünki ki bu o bir biz siz onlar mən sən da də ya yaxud həm hər heç nə niyə necə harada
    üçün kimi qədər sonra əvvəl görə qarşı arasında həmçinin digər olan olaraq olur oldu idi isə yox var deyil bunu
    bunun buna onun ona onları bunlar belə elə çox az hansı hansı ki əgər məsələn yəni artıq hələ daha ən
  `),
  de: list(`
    aber alle allem allen aller alles als also am an ander andere anderem anderen anderer anderes auch auf aus bei bin
    bis bist da damit dann das dass dein deine dem den der des dessen dich die dies diese diesem diesen dieser dieses
    dir doch dort du durch ein eine einem einen einer eines einige er es etwas euch euer für gegen gewesen hab habe
    haben hat hatte hier hin hinter ich ihm ihn ihnen ihr ihre im in indem ins ist jede jedem jeden jeder jedes jene
    jetzt kann kein keine können man manche mein meine mich mir mit muss nach nicht nichts noch nun nur ob oder ohne
    sehr sein seine sich sie sind so solche soll sondern sonst über um und uns unser unter viel vom von vor während
    war waren warum was weil welche wenn werden wie wieder will wir wird wo wollen würde zu zum zur zwar zwischen
  `),
  fr: list(`
    au aux avec ce ces dans de des du elle en et eux il ils je la le les leur leurs lui ma mais me même mes moi mon ne
    nos notre nous on ou où par pas pour qu que qui sa se ses son sur ta te tes toi ton tu un une vos votre vous c d j
    l m n s t y été être avoir ont est sont était fait comme plus aussi donc ainsi alors cette cet entre sans sous très
    tout tous toute toutes peut doit chaque dont car si
  `),
  es: list(`
    de la que el en y a los del se las por un para con no una su al lo como más pero sus le ya o este sí porque esta
    entre cuando muy sin sobre también me hasta hay donde quien desde todo nos durante todos uno les ni contra otros
    ese eso ante ellos e esto mí antes algunos qué unos yo otro otras otra él tanto esa estos mucho quienes nada muchos
    cual poco ella estar estas algunas algo nosotros es son ser fue era está han ha puede cada así tiene
  `),
  pl: list(`
    i w z na do nie się to że jest jak a o od po za przez dla czy ale lub oraz także jego jej ich ten ta te tym tego
    który która które których może można być był była było były będzie są ma mają już tylko bardzo więc jednak gdy
    jeśli między pod nad przed bez przy np
  `),
});

/**
 * Extra English words that end a candidate key phrase although they are not classic stopwords:
 * frequent verbs, adverbs and discourse words. Without part-of-speech tagging this keeps phrases
 * like "firms gain competitive advantage" from being treated as one term.
 */
export const EN_PHRASE_BREAKERS = list(`
  add adds added achieve achieves achieved affect affects allow allows allowed apply applies applied argue argues
  argued ask asks asked assess assume assumes become becomes believe believes build builds built call calls called
  cause causes caused changed choose chooses combine combines combined compare compares compared
  consider considers considered consist consists contain contains continue continues create creates created define
  defines defined depend depends depended describe describes described determine determines develop develops
  developed differ differs distinguish distinguishes distinguished do does emphasise emphasises emphasize emphasizes
  enable enables encourage encourages ensure ensures exist exists explain explains explained express expressed face
  faces find finds found focus focuses follow follows followed gain gains gained get gets give gives given go goes
  happen happens help helps helped hold holds identify identifies identified include includes included including
  increase increases introduce introduced involve involves keep keeps known lead leads led
  learn learns leave leaves link links look looks lose loses lost make makes made mean means meant move moves
  offer offers offered make perform performs place places produce produces propose proposes proposed provide
  provides provided put raise raises reach reduce reduces refer refers referred reflect reflects relate relates
  related remain remains remove removes replace replaced require requires required result results say says see sees
  seen seem show shows showed shown start starts state states stated studied suggest suggests suggested
  take takes taken tell tells tend tends think thinks try tries turn turns understand understands
  use uses used using want wants work works worked write writes written called known based according always often
  usually simply mainly mostly largely especially particularly typically generally rather still already therefore
  thus hence instead also however although because whether while whereas unlike despite example examples instance
  e.g i.e etc first second third finally firstly secondly lastly next then later earlier today currently new main
  key important different various several many certain specific particular general basic major good great high low
  large small same own whole possible real simple typical common overall entire further additional following above
  below usual clear clearly better best worse worst able unable likely unlikely easy easily difficult hard harder
  less least more most much little long longer short whose way ways lot lots kind kinds sort thing things something
  aspect aspects part parts number numbers yes words term terms idea ideas question questions answer answers point
  points case cases fact facts reason reasons problem problems issue issues result results lecture lectures slide
  slides chapter chapters section sections page pages figure table note notes summary exam exams student students
  text texts topic topics remember make sure stand stands receive receives send sends accept accepts carry carries
  bear bears pass passes
`);

/** Words that are never good key terms on their own (too generic), in any position. */
export const GENERIC_TERMS = list(`
  approach approaches concept concepts theory theories model models framework frameworks process processes method
  methods idea ideas view views factor factors element elements type types level levels way ways example examples
  aspect aspects area areas form forms role roles group groups part parts thing things time times people person
  company companies firm firms organisation organisations organization organizations business businesses manager
  managers employee employees work job jobs value values result results question questions answer answers term terms
  author authors research study studies paper article lecture course student students chapter section slide page
  figure table summary conclusion introduction overview definition definitions use uses need needs one two three
  four five six seven eight nine ten year years world market markets case cases problem problems issue issues
  important key main basic general new different other various
`);

/** Detects the dominant stopword language of a text. Returns { lang, confidence } (lang may be null). */
export const STOPWORD_LANGS = Object.keys(STOPWORDS);
