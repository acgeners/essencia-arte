import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { emDemonstracao } from "@/lib/demonstracao"

export const metadata: Metadata = {
  title: "Sobre esta demonstração",
  description: "Loja de demonstração (portfólio): o que é simulado, como funciona a loja real e privacidade.",
}

const REPOSITORIO = "https://github.com/acgeners/essencia-arte"

/**
 * Explica o modo demonstração (portfólio, 2026-12-15). Também é o destino dos
 * links de WhatsApp na demonstração (#whatsapp). Fora dela, a página não existe.
 */
export default function DemonstracaoPage() {
  if (!emDemonstracao()) notFound()

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
      <h1 className="font-display text-3xl font-semibold text-foreground">Sobre esta demonstração</h1>
      <p className="mt-4 text-base text-muted-foreground">
        Esta é a versão de demonstração da loja Essência &amp; Arte, publicada como projeto de portfólio. A loja funciona de
        ponta a ponta (vitrine, personalização, sacola e checkout), mas nada sai do site: nenhum pedido é gravado e
        nenhum pagamento é cobrado.
      </p>

      <section className="mt-10 space-y-3">
        <h2 className="font-display text-xl font-semibold text-foreground">O que é simulado</h2>
        <ul className="list-disc space-y-2 pl-5 text-sm text-foreground">
          <li>
            <strong>Pedidos:</strong> o servidor confere as peças, os preços, o estoque e a entrega como na loja real, mas
            não grava o pedido. O código mostrado começa com <code>DEMO-</code>.
          </li>
          <li>
            <strong>Pagamento:</strong> nenhum PIX é gerado. O QR Code e o copia-e-cola aparecem desativados.
          </li>
          <li>
            <strong>WhatsApp:</strong> os botões trazem você a esta página, sem abrir conversa com ninguém.
          </li>
          <li>
            <strong>Cadastro de clientes:</strong> desativado.
          </li>
        </ul>
      </section>

      <section className="mt-10 space-y-3">
        <h2 className="font-display text-xl font-semibold text-foreground">Como funciona na loja real</h2>
        <ul className="list-disc space-y-2 pl-5 text-sm text-foreground">
          <li>O pedido é gravado numa única transação no banco, com o estoque reservado e limites contra pedidos abusivos.</li>
          <li>O cliente paga a entrada por um PIX com o valor exato e o código do pedido.</li>
          <li>
            A loja confere o extrato e registra o pagamento no painel administrativo, num livro financeiro que só aceita
            acréscimos. Dali, o pedido segue para produção, entrega, cancelamento ou reembolso.
          </li>
        </ul>
      </section>

      <section id="whatsapp" className="mt-10 scroll-mt-48 space-y-3">
        <h2 className="font-display text-xl font-semibold text-foreground">WhatsApp</h2>
        <p className="text-sm text-foreground">
          Na loja real, estes botões abrem uma conversa com a loja (ou, no painel, com o cliente), já com a mensagem pronta.
          Na demonstração, nenhuma mensagem é enviada a ninguém.
        </p>
      </section>

      <section className="mt-10 space-y-3">
        <h2 className="font-display text-xl font-semibold text-foreground">Privacidade</h2>
        <p className="text-sm text-foreground">
          Esta demonstração não grava os dados do formulário de compra nem cria contas. Os dados de exemplo já vêm
          preenchidos: não é preciso usar dados reais. Como em qualquer site, a hospedagem registra dados técnicos de
          acesso, como o endereço IP, para funcionar e se proteger.
        </p>
      </section>

      <section className="mt-10 space-y-3">
        <h2 className="font-display text-xl font-semibold text-foreground">O projeto</h2>
        <p className="text-sm text-foreground">
          O código, as decisões técnicas e a forma como o projeto foi desenvolvido, com assistência de IA, estão no{" "}
          <a href={REPOSITORIO} target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline underline-offset-2">
            repositório público
          </a>
          .
        </p>
      </section>

      <div className="mt-12">
        <Link
          href="/"
          className="inline-flex items-center justify-center rounded-[var(--radius-lg)] bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition-all hover:bg-primary-hover"
        >
          Voltar à loja
        </Link>
      </div>
    </div>
  )
}
