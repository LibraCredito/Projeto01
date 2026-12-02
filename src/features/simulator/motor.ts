import { SimulacaoErro, simular } from '@/features/simulator/simulador'

/** O formulário não pergunta a taxa: vai fixa para o simulador. */
export const JUROS_PADRAO = 1.19

/** Recusa do simulador (400): a mensagem é para mostrar à pessoa. */
export class SimuladorRecusou extends Error {}

export type PedidoSimulacao = {
  vlrImovel: number
  valorSolicitado: number
  numeroParcelas: number
  carencia: number
  amortizacao: 'PRICE' | 'SAC'
}

export type Simulacao = {
  valorCredito: number
  valorLiberado: number
  iof: number
  custasOperacao: number
  taxaMensal: number
  primeiraParcela: number
  parcelaMeio: number
  ultimaParcela: number
  /** Em %. 1.42 significa 1,42% a.m. */
  cetMensal: number | null
  cetAnual: number | null
}

type Registro = Record<string, unknown>

function asRegistro(value: unknown): Registro | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Registro
}

/** Campos às vezes chegam como array de um elemento: vale o primeiro. */
function primeiro(value: unknown): unknown {
  return Array.isArray(value) ? value[0] : value
}

function numero(value: unknown): number | null {
  const raw = primeiro(value)
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null
  if (typeof raw !== 'string') return null
  let text = raw.replace(/[R$%\s]/g, '')
  if (text.includes(',')) text = text.replace(/\./g, '').replace(',', '.')
  const n = Number(text)
  return text && Number.isFinite(n) ? n : null
}

function campo(origem: Registro | null, ...nomes: string[]): unknown {
  if (!origem) return undefined
  for (const nome of nomes) {
    if (nome in origem) return origem[nome]
  }
  const chaves = Object.keys(origem)
  for (const nome of nomes) {
    const achada = chaves.find((chave) => chave.toLowerCase() === nome.toLowerCase())
    if (achada) return origem[achada]
  }
  return undefined
}

/** CET pode vir em fração (0.0142) ou em % (1.42). */
function percentual(value: number | null, limiteFracao: number): number | null {
  if (value === null) return null
  return value < limiteFracao ? value * 100 : value
}

function linhasDe(parcelas: unknown): Registro[] {
  if (Array.isArray(parcelas)) return parcelas.map(asRegistro).filter((linha): linha is Registro => !!linha)
  const registro = asRegistro(parcelas)
  return registro ? Object.values(registro).map(asRegistro).filter((linha): linha is Registro => !!linha) : []
}

export function lerResposta(body: unknown, valorEnviado: number): Simulacao {
  const raiz = asRegistro(body)
  const gerais = asRegistro(primeiro(campo(raiz, 'infos_gerais')))
  if (!gerais) throw new Error('Resposta do motor sem infos_gerais.')

  const cobradas = linhasDe(campo(raiz, 'parcelas'))
    .map((linha) => numero(campo(linha, 'parcela_final')) ?? 0)
    .filter((valor) => valor > 0)

  const primeira = numero(campo(gerais, 'parcela')) || cobradas[0]
  if (!primeira) throw new Error('Resposta do motor sem parcela.')

  const valorCredito = numero(campo(gerais, 'Valor_do_credito')) ?? 0
  const valorLiberado = numero(campo(gerais, 'Valor_liberado')) ?? valorEnviado
  const juros = asRegistro(primeiro(campo(gerais, 'infos_juros')))
  const cet = asRegistro(primeiro(campo(gerais, 'infos_CET')))

  return {
    valorCredito,
    valorLiberado,
    iof: numero(campo(gerais, 'IOF')) ?? 0,
    custasOperacao: numero(campo(gerais, 'custas_operacao')) ?? Math.max(0, valorCredito - valorLiberado),
    taxaMensal: numero(campo(juros, 'taxa_mensal')) ?? JUROS_PADRAO,
    primeiraParcela: primeira,
    parcelaMeio: cobradas[Math.floor(cobradas.length / 2)] ?? primeira,
    ultimaParcela: cobradas[cobradas.length - 1] ?? primeira,
    cetMensal: percentual(numero(campo(cet, 'tir_mensal_CET')), 0.5),
    cetAnual: percentual(numero(campo(cet, 'CET_Anual')), 1),
  }
}

/** Mesmo cálculo do POST /simulador do servidor, rodando no navegador. */
export function simularPedido(pedido: PedidoSimulacao): Simulacao {
  try {
    const resposta = simular({
      vlr_imovel: pedido.vlrImovel,
      valor_solicitado: pedido.valorSolicitado,
      juros: JUROS_PADRAO,
      numero_parcelas: pedido.numeroParcelas,
      carencia: pedido.carencia,
      amortizacao: pedido.amortizacao,
    })
    return lerResposta(resposta, pedido.valorSolicitado)
  } catch (err) {
    if (err instanceof SimulacaoErro && err.status === 400) throw new SimuladorRecusou(err.message)
    throw err
  }
}
