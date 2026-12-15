package br.com.fisiovision.content

import org.jooq.DSLContext

/** Apaga a ficha de uma estrutura e o que depende dela (cartões e o estudo deles), para o teste começar limpo. */
fun DSLContext.forgetFicha(concept: String) {
    val cards = "select f.id from flashcard f join content_item i on i.id = f.item_id where i.concept_id = ?"
    execute("delete from card_review where card_id in ($cards)", concept)
    execute("delete from card_progress where card_id in ($cards)", concept)
    execute("delete from flashcard where item_id in (select id from content_item where concept_id = ?)", concept)
    execute("delete from content_item where concept_id = ?", concept)
}
