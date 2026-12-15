package br.com.fisiovision.content.sources

import br.com.fisiovision.platform.web.RuleException
import org.apache.pdfbox.Loader
import org.apache.pdfbox.io.IOUtils
import org.apache.pdfbox.pdmodel.PDDocument
import org.apache.pdfbox.text.PDFTextStripper
import java.nio.file.Files
import java.nio.file.Path

data class PdfFacts(val pages: List<String>) {
    val pagesWithoutText get() = pages.count { it.trim().length < MIN_TEXT }

    private companion object {
        const val MIN_TEXT = 20
    }
}

/**
 * Abre o PDF enviado e lê o texto página a página. Não confia na extensão nem no tipo que o navegador
 * declarou: confere a assinatura do arquivo e deixa o PDFBox recusar o que não for PDF de verdade.
 */
object PdfInspector {
    private const val MAX_PAGES = 3_000

    fun inspect(file: Path): PdfFacts {
        val header = Files.newInputStream(file).use { it.readNBytes(5) }
        if (!header.contentEquals("%PDF-".toByteArray())) throw notPdf()
        val document: PDDocument = try {
            // Objetos grandes vão para arquivo temporário, não para a memória.
            Loader.loadPDF(file.toFile(), "", null, null, IOUtils.createTempFileOnlyStreamCache())
        } catch (_: Exception) {
            throw notPdf()
        }
        return document.use { pdf ->
            if (pdf.isEncrypted && !pdf.currentAccessPermission.canExtractContent()) {
                throw RuleException("PDF_PROTEGIDO", "Este PDF tem senha ou bloqueia a leitura do texto.")
            }
            if (pdf.numberOfPages >
                MAX_PAGES
            ) {
                throw RuleException("PDF_GRANDE", "PDF com mais de $MAX_PAGES páginas. Divida o arquivo.")
            }
            val stripper = PDFTextStripper()
            PdfFacts(
                (1..pdf.numberOfPages).map { page ->
                    stripper.startPage = page
                    stripper.endPage = page
                    stripper.getText(pdf)
                },
            )
        }
    }

    private fun notPdf() = RuleException("NAO_E_PDF", "O arquivo não é um PDF válido.")
}
