export class SimulacaoErro extends Error {
  status: number
  constructor(message: string, status?: number)
}

export type LinhaSimulacao = {
  parcela: number
  saldo_devedor: number
  juros: number
  amortizacao: number
  parcela_normal: number
  seguros_taxa: number
  parcela_final: number
}

export type EntradaSimulacao = {
  vlr_imovel: number | string
  valor_solicitado: number | string
  juros: number | string
  numero_parcelas: number | string
  carencia: number | string
  amortizacao: 'PRICE' | 'SAC'
  data_contrato?: string | Date
}

export type RespostaSimulacao = {
  status: true
  parcelas: LinhaSimulacao[]
  tamanho: number
  infos_gerais: {
    Valor_do_credito: number
    Valor_liberado: number
    Prazo: number
    Carencia: string
    Valor_garantia: number
    infos_juros: { taxa_mensal: number; taxa_anual: number }
    ipca: string
    Seguro_prestamista: string
    Seguro_DFI: string
    infos_CET: { tir_mensal_CET: string; CET_Anual: string } | null
    IOF: number
    custas_segmentado: Record<string, number>
    custas_operacao: number
    Amortizacao: 'PRICE' | 'SAC'
    parcela: number
  }
}

export function simular(dados: EntradaSimulacao): RespostaSimulacao
