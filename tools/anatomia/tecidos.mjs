// De que é feita cada peça. O palco escolhe cor e brilho por aqui (frontend/src/lab/tecidos.ts tem a mesma lista).

const ORGANS = [
  [/liver/i, 'figado'],
  [/gallbladder|bile duct/i, 'vesicula'],
  [/stomach/i, 'estomago'],
  [/colon|duodenum|jejunum|appendix|taenia|caecum|rectum/i, 'intestino'],
  [/omentum|mesocolon|meso-appendix/i, 'gordura'],
  [/oesophagus|pharynx/i, 'esofago'],
  [/tongue|uvula|palate|gingiva|mucosa/i, 'mucosa'],
  [/pancrea/i, 'pancreas'],
  [/parotid|sublingual|submandibular/i, 'glandula'],
  [/lobe of (left|right) lung/i, 'pulmao'],
  [/bronch|trachea/i, 'bronquio'],
  [/epiglottis/i, 'cartilagem'],
  [/pleura/i, 'pleura'],
  [/kidney/i, 'rim'],
  [/renal pelvis|ureter|bladder|urethra/i, 'bexiga'],
  [/testis|epididymis|ductus|seminal|ejaculatory|prostate/i, 'genital'],
  [/penis/i, 'eretil'],
  [/spleen/i, 'baco'],
  [/./, 'glandula'],
]

const ASCENDING = /gracile fasciculus|cuneate|spinocerebellar|spinothalamic|spinotectal|posterolateral tract/i
const DESCENDING = /corticospinal|reticulospinal|rubrospinal|vestibulospinal|tectospinal/i

/** @param system sistema de origem do modelo (skeleton, muscles…) @param number item da TA2, quando há */
export function tissueOf(system, en, number) {
  switch (system) {
    case 'skeleton':
      if (/tooth|incisor|canine|premolar|molar/i.test(en)) return 'dente'
      if (/sinus of|cells of/i.test(en)) return 'seio'
      return /cartilage/i.test(en) ? 'cartilagem' : 'osso'
    case 'joints':
      if (/disc|meniscus|labrum|symphysis|cartilage|nucleus pulposus/i.test(en)) return 'cartilagem'
      if (/capsule|membrane|frenula|zona/i.test(en)) return 'capsula'
      return /fat pad/i.test(en) ? 'gordura' : 'ligamento'
    case 'muscles':
      // A aponeurose palmar e a plantar são fáscia espessa e escondem os músculos da mão e do pé.
      if (/fascia|septum|retinaculum|(palmar|plantar) aponeurosis/i.test(en) && !/^tensor/i.test(en)) return 'fascia'
      if (/bursa|sheath/i.test(en)) return 'bolsa'
      if (/tendon|aponeurosis|linea alba|ligament|\btract\b|\barch\b|\bring\b|trochlea|\btarsus\b/i.test(en))
        return 'tendao'
      return 'musculo'
    case 'nerves':
      if (ASCENDING.test(en)) return 'trato-ascendente'
      if (DESCENDING.test(en)) return 'trato-descendente'
      if (number >= 6740 && number < 6830) return /retina/i.test(en) ? 'nervo' : 'olho'
      if (number >= 6846 && number < 6970) return number < 6860 ? 'glandula' : 'cartilagem'
      if (/ventricle|aqueduct|central canal|choroid/i.test(en)) return 'ventriculo'
      if (/dura|falx|tentorium/i.test(en)) return 'fascia'
      if (number >= 6145 && number < 6740) return 'nervo'
      if (/nucle|putamen|pallidus|thalamus|amygdal|hippocampus|substance|horn/i.test(en)) return 'nucleo'
      return 'encefalo'
    case 'vessels':
      if (/atrium$|ventricle$/i.test(en)) return 'coracao'
      if (/leaflet|papillary/i.test(en)) return 'valva'
      if (/pulmonary (trunk|artery)|artery of (left|right) lung|bifurcation of pulmonary/i.test(en))
        return 'arteria-pulmonar'
      if (/pulmonary vein|vein of (left|right) lung/i.test(en)) return 'veia-pulmonar'
      if (/portal|mesenteric vein|splenic vein|gastro-omental vein|colic vein|sigmoid vein/i.test(en)) return 'porta'
      return /vein|vena|venous|sinus/i.test(en) ? 'veia' : 'arteria'
    case 'organs':
      return ORGANS.find(([rule]) => rule.test(en))[1]
    case 'lymphoid':
      return /tonsil/i.test(en) ? 'mucosa' : 'linfonodo'
    case 'regions':
      if (/hair|eyelash/i.test(en)) return 'cabelo'
      return /nail/i.test(en) ? 'unha' : 'pele'
    default:
      return 'osso'
  }
}
