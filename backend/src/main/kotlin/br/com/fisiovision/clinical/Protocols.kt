package br.com.fisiovision.clinical

import br.com.fisiovision.content.ClinicalExtras
import br.com.fisiovision.content.ClinicalKind
import br.com.fisiovision.content.ClinicalShelf
import br.com.fisiovision.content.EducationalNotice
import br.com.fisiovision.content.EvidenceLevel
import br.com.fisiovision.content.ProtocolBody
import br.com.fisiovision.content.PublishedClinical
import br.com.fisiovision.content.ReviewSeal
import br.com.fisiovision.platform.persistence.schema.tables.references.PROTOCOL_PROGRESS
import br.com.fisiovision.platform.toDb
import br.com.fisiovision.platform.web.NotFoundException
import org.jooq.DSLContext
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock

data class ProtocolSummary(
    val id: String,
    val title: String,
    val summary: String?,
    val regionId: String?,
    val guidelineId: String,
    val evidence: EvidenceLevel,
    /** A evidência do protocolo, ou de algum exercício dele, é limitada. */
    val limitedEvidence: Boolean,
    val phases: Int,
    val studiedPhases: Int,
)

/** `number` é a versão que estava no ar quando a pessoa marcou a fase. */
data class PhaseProgress(val phaseId: String, val number: Int, val studiedAt: String)

data class ProtocolView(
    val id: String,
    val notice: String,
    val number: Int,
    val title: String,
    val summary: String?,
    val objective: String?,
    val regionId: String?,
    val limitedEvidence: Boolean,
    val body: ProtocolBody,
    val extras: ClinicalExtras,
    val review: ReviewSeal,
    val publishedAt: String,
    val progress: List<PhaseProgress>,
)

/** Protocolos publicados e as fases que cada pessoa já estudou. */
@Service
@Transactional
class ProtocolService(private val db: DSLContext, private val shelf: ClinicalShelf, private val clock: Clock) {
    private val p = PROTOCOL_PROGRESS

    @Transactional(readOnly = true)
    fun list(userId: String): List<ProtocolSummary> {
        val studied = db.selectFrom(p).where(p.USER_ID.eq(userId)).fetch().groupBy({ it.itemId }) { it.phaseId }
        return shelf.published(ClinicalKind.PROTOCOLO).map { item ->
            val body = item.protocol!!
            val done = studied[item.id].orEmpty().toSet()
            ProtocolSummary(
                item.id, item.title, item.summary, item.regionId, body.guidelineId!!, body.evidence.level!!,
                limited(body), body.phases.size, body.phases.count { it.id in done },
            )
        }
    }

    @Transactional(readOnly = true)
    fun view(userId: String, id: String): ProtocolView {
        val item = published(id)
        val body = item.protocol!!
        return ProtocolView(
            id = item.id,
            notice = EducationalNotice.of(ClinicalKind.PROTOCOLO),
            number = item.number,
            title = item.title,
            summary = item.summary,
            objective = item.objective,
            regionId = item.regionId,
            limitedEvidence = limited(body),
            body = body,
            extras = shelf.extras(item),
            review = item.review,
            publishedAt = item.publishedAt,
            progress = db.selectFrom(p).where(p.USER_ID.eq(userId), p.ITEM_ID.eq(id)).fetch {
                PhaseProgress(it.phaseId, it.number, it.studiedAt)
            },
        )
    }

    fun mark(userId: String, id: String, phaseId: String, studied: Boolean): ProtocolView {
        val item = published(id)
        if (item.protocol!!.phases.none { it.id == phaseId }) {
            throw NotFoundException("FASE_NAO_ENCONTRADA", "Este protocolo não tem essa fase.")
        }
        db.deleteFrom(p).where(p.USER_ID.eq(userId), p.ITEM_ID.eq(id), p.PHASE_ID.eq(phaseId)).execute()
        if (studied) {
            db.insertInto(p).set(p.USER_ID, userId).set(p.ITEM_ID, id).set(p.PHASE_ID, phaseId)
                .set(p.NUMBER, item.number).set(p.STUDIED_AT, clock.instant().toDb()).execute()
        }
        return view(userId, id)
    }

    private fun limited(body: ProtocolBody) = body.evidence.level!!.limited ||
        body.phases.any { phase -> phase.exercises.any { it.evidence.level!!.limited } }

    private fun published(id: String): PublishedClinical = shelf.published(ClinicalKind.PROTOCOLO, id)
        ?: throw NotFoundException("PROTOCOLO_NAO_ENCONTRADO", "Este protocolo não está no ar.")
}
