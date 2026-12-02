import { useMemo } from 'react'

import { simularPedido, SimuladorRecusou, type PedidoSimulacao, type Simulacao } from '@/features/simulator/motor'

const LIMITE_CACHE = 40

type Resultado = { simulacao: Simulacao | null; recusa: string }

const SEM_PEDIDO: Resultado = { simulacao: null, recusa: '' }
const cache = new Map<string, Resultado>()

function calcular(pedido: PedidoSimulacao): Resultado {
  try {
    return { simulacao: simularPedido(pedido), recusa: '' }
  } catch (err) {
    if (!(err instanceof SimuladorRecusou)) console.warn('Falha no simulador.', err)
    const recusa = err instanceof SimuladorRecusou ? err.message : 'Não conseguimos simular com esses valores.'
    return { simulacao: null, recusa }
  }
}

/** Simulação calculada no navegador; cada pedido (inclusive PRICE e SAC) é calculado uma vez só. `null` desliga. */
export function useSimulacao(pedido: PedidoSimulacao | null): Resultado {
  const chave = pedido
    ? [new Date().toDateString(), pedido.vlrImovel, pedido.valorSolicitado, pedido.numeroParcelas, pedido.carencia, pedido.amortizacao].join('|')
    : ''

  return useMemo(() => {
    if (!pedido) return SEM_PEDIDO
    const guardado = cache.get(chave)
    if (guardado) return guardado
    const resultado = calcular(pedido)
    if (cache.size >= LIMITE_CACHE) {
      const maisAntigo = cache.keys().next().value
      if (maisAntigo !== undefined) cache.delete(maisAntigo)
    }
    cache.set(chave, resultado)
    return resultado
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave])
}
