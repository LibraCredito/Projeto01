import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'

import { Button } from '@/components/ui/Button'
import { CityField } from '@/features/simulator/CityField'
import { Wrap } from '@/components/ui/Wrap'
import { enviarSimulacao, SimulacaoFormError, textoEspera, textoMotivo, type SimulacaoRecente } from '@/features/simulator/api'
import { JUROS_PADRAO, type PedidoSimulacao } from '@/features/simulator/motor'
import { useSimulacao } from '@/features/simulator/useSimulacao'
import { cn } from '@/lib/utils'

const MIN_IMOVEL = 200_000
const MIN_CRED = 100_000
const LTV = 0.5
const PRAZO_MIN = 36
const PRAZO_MAX = 240
const WHATSAPP_URL = 'https://api.whatsapp.com/send/?phone=551640099494&text&type=phone_number&app_absent=0'

type Urgency = 'imediata' | 'semanas' | 'meses' | 'pesquisando' | null
type Amort = 'price' | 'sac'

function onlyDigits(v: string) {
  return v.replace(/\D/g, '')
}

function formatMoney(n: number) {
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
}

function formatMoneyDec(n: number) {
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

function formatPct(n: number) {
  return n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function parseMoney(v: string) {
  const d = onlyDigits(v)
  return d ? Number(d) : 0
}

function maskMoneyInput(v: string) {
  const n = parseMoney(v)
  if (!n) return ''
  return formatMoney(n)
}

function maskPhone(value: string) {
  const digits = value.replace(/\D/g, '').slice(0, 11)
  if (digits.length <= 2) return digits.length ? `(${digits}` : ''
  if (digits.length <= 7) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`
}

function maskCep(value: string) {
  const d = onlyDigits(value).slice(0, 8)
  if (d.length <= 5) return d
  return `${d.slice(0, 5)}-${d.slice(5)}`
}

function BikeBadge() {
  return (
    <svg
      width="34"
      height="22"
      viewBox="0 0 46 28"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <circle cx="9" cy="19" r="7" />
      <circle cx="37" cy="19" r="7" />
      <path d="M9 19h8l6-10h6" />
      <path d="M23 19l-4-7h-5" />
      <circle cx="29" cy="9" r="2" />
    </svg>
  )
}

const URGENCY_OPTS: { id: NonNullable<Urgency>; label: string; hint: string; escala: 1 | 2 | 3 | 4 }[] = [
  { id: 'imediata', label: 'Para ontem', hint: 'É urgente, quanto antes melhor', escala: 4 },
  { id: 'semanas', label: 'Nas próximas semanas', hint: 'Tenho um plano em andamento', escala: 3 },
  { id: 'meses', label: 'Nos próximos meses', hint: 'Estou me organizando com calma', escala: 2 },
  { id: 'pesquisando', label: 'Ainda estou só pesquisando', hint: 'Quero entender se faz sentido', escala: 1 },
]

export function SimulacaoPage() {
  const [step, setStep] = useState(1)
  const [urgency, setUrgency] = useState<Urgency>(null)

  const [imovelStr, setImovelStr] = useState('')
  const [cep, setCep] = useState('')
  const [cepStatus, setCepStatus] = useState('')
  const [rua, setRua] = useState('')
  const [bairro, setBairro] = useState('')
  const [cidade, setCidade] = useState('')
  const [numero, setNumero] = useState('')
  const [complemento, setComplemento] = useState('')
  const [financiado, setFinanciado] = useState('nao')
  const [saldoStr, setSaldoStr] = useState('')

  const [amountStr, setAmountStr] = useState('')
  const [prazoStr, setPrazoStr] = useState('120')
  const [prazoAviso, setPrazoAviso] = useState('')
  const [amort, setAmort] = useState<Amort>('price')

  const [nome, setNome] = useState('')
  const [tel, setTel] = useState('')
  const [email, setEmail] = useState('')
  const [formWarn, setFormWarn] = useState(false)
  const [formError, setFormError] = useState('')
  const [sending, setSending] = useState(false)
  const sendingRef = useRef(false)
  const [modal, setModal] = useState<'sucesso' | 'recente' | null>(null)
  const [recente, setRecente] = useState<SimulacaoRecente | null>(null)

  const imovel = parseMoney(imovelStr)
  const saldo = parseMoney(saldoStr)
  const amount = parseMoney(amountStr)
  const prazoDigitado = Number(prazoStr) || 0
  const prazo = prazoDigitado ? Math.min(PRAZO_MAX, Math.max(PRAZO_MIN, prazoDigitado)) : 0

  const limite = imovel * LTV
  const liquido = Math.max(0, limite - (financiado === 'sim' ? saldo : 0))
  const creditoFinal = Math.min(amount || 0, liquido)
  const belowMinImovel = imovel > 0 && imovel < MIN_IMOVEL
  const saldoBloqueia =
    financiado === 'sim' && imovel >= MIN_IMOVEL && saldo > 0 && saldo > liquido * 0.6 + 0.01

  const pedido = useMemo<PedidoSimulacao | null>(() => {
    if (creditoFinal < MIN_CRED || belowMinImovel || saldoBloqueia || !prazo) return null
    return {
      vlrImovel: imovel,
      valorSolicitado: creditoFinal,
      numeroParcelas: prazo,
      carencia: 0,
      amortizacao: amort === 'price' ? 'PRICE' : 'SAC',
    }
  }, [imovel, creditoFinal, prazo, amort, belowMinImovel, saldoBloqueia])

  const { simulacao: estimate, recusa } = useSimulacao(pedido)
  const parcelaMeio = estimate?.parcelaMeio ?? 0

  useEffect(() => {
    const digits = onlyDigits(cep)
    if (digits.length !== 8) {
      setCepStatus('')
      return
    }
    let cancelled = false
    setCepStatus('Buscando endereço…')
    fetch(`https://viacep.com.br/ws/${digits}/json/`)
      .then((r) => r.json())
      .then((data: { erro?: boolean; logradouro?: string; bairro?: string; localidade?: string; uf?: string }) => {
        if (cancelled) return
        if (data.erro) {
          setCepStatus('CEP não encontrado. Preencha o endereço manualmente.')
          return
        }
        setRua(data.logradouro ?? '')
        setBairro(data.bairro ?? '')
        setCidade(data.localidade && data.uf ? `${data.localidade} - ${data.uf}` : '')
        setCepStatus('Endereço preenchido pelo CEP.')
      })
      .catch(() => {
        if (!cancelled) setCepStatus('Não foi possível consultar o CEP agora.')
      })
    return () => {
      cancelled = true
    }
  }, [cep])

  const step2Ok =
    imovel >= MIN_IMOVEL &&
    onlyDigits(cep).length === 8 &&
    numero.trim().length > 0 &&
    !saldoBloqueia

  const step3Ok =
    creditoFinal >= MIN_CRED && prazo > 0 && !recusa && !belowMinImovel && !saldoBloqueia

  function ajustarPrazo(n: number) {
    const ajustado = Math.min(PRAZO_MAX, Math.max(PRAZO_MIN, n))
    setPrazoStr(String(ajustado))
    setPrazoAviso(
      `Ajustamos para ${ajustado} meses: o prazo vai de ${PRAZO_MIN} a ${PRAZO_MAX} meses.`,
    )
  }

  function onPrazoChange(value: string) {
    const digits = onlyDigits(value).slice(0, 3)
    const n = Number(digits)
    if (n > PRAZO_MAX) {
      ajustarPrazo(n)
      return
    }
    setPrazoStr(digits)
    setPrazoAviso('')
  }

  function onPrazoBlur() {
    if (prazoDigitado && prazoDigitado < PRAZO_MIN) ajustarPrazo(prazoDigitado)
  }

  function go(n: number) {
    setStep(n)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function reiniciar() {
    setModal(null)
    setRecente(null)
    setUrgency(null)
    setImovelStr('')
    setCep('')
    setCepStatus('')
    setRua('')
    setBairro('')
    setCidade('')
    setNumero('')
    setComplemento('')
    setFinanciado('nao')
    setSaldoStr('')
    setAmountStr('')
    setPrazoStr('120')
    setPrazoAviso('')
    setAmort('price')
    setNome('')
    setTel('')
    setEmail('')
    setFormWarn(false)
    setFormError('')
    go(1)
  }

  async function submitLead(e: FormEvent) {
    e.preventDefault()
    const contatoOk =
      nome.trim().length > 2 &&
      tel.replace(/\D/g, '').length >= 10 &&
      email.includes('@')
    setFormWarn(!contatoOk)
    setFormError('')
    if (!contatoOk) return
    if (!cidade.trim()) {
      setFormError('Volta um passo e escolhe a cidade da garantia.')
      return
    }
    if (sendingRef.current) return

    const parcelaBruta = estimate?.primeiraParcela ?? 0
    const opcao = URGENCY_OPTS.find((o) => o.id === urgency)
    const ruaNum = [rua.trim(), numero.trim()].filter(Boolean).join(', ')
    const endereco = [ruaNum, cep.trim() ? `CEP ${cep.trim()}` : '', bairro.trim(), cidade.trim()]
      .filter(Boolean)
      .join(' · ')
    sendingRef.current = true
    setSending(true)
    try {
      const resultado = await enviarSimulacao({
        nome: nome.trim(),
        email: email.trim(),
        tel,
        credito: creditoFinal,
        prazo,
        imovel,
        cidade: cidade.trim(),
        escala: opcao?.escala,
        endereco,
        logradouro: rua.trim() || undefined,
        numero: numero.trim() || undefined,
        cep: cep.trim() || undefined,
        bairro: bairro.trim() || undefined,
        complemento: complemento.trim() || undefined,
        parcela: parcelaBruta > 0 ? Math.round(parcelaBruta * 100) / 100 : undefined,
        amort,
        urgencia: opcao?.label,
        financiado: financiado === 'sim' ? 'sim' : 'nao',
        origem: window.location.href,
      })
      if (resultado.ok) {
        setRecente(null)
        setModal('sucesso')
      } else {
        setRecente(resultado)
        setModal('recente')
      }
    } catch (err) {
      if (err instanceof SimulacaoFormError && err.kind === 'validacao') {
        setFormError(err.errors.join(' · '))
      } else if (err instanceof SimulacaoFormError) {
        setFormError(err.errors[0])
      } else {
        setFormError('Não conseguimos enviar a simulação agora. Tente de novo em alguns minutos.')
      }
    } finally {
      sendingRef.current = false
      setSending(false)
    }
  }

  const leftCopy = [
    {
      title: (
        <>
          Simule um <span className="em">crédito</span> com seu imóvel em garantia.
        </>
      ),
      lead: 'Sua casa abre portas para um crédito de verdade justo. Leva 2 minutos, é grátis e não afeta o seu score.',
    },
    {
      title: (
        <>
          Agora, sobre o seu <span className="em">imóvel</span>.
        </>
      ),
      lead: 'É ele que garante as menores taxas do mercado. Digite o CEP que a gente encontra o endereço para você.',
    },
    {
      title: (
        <>
          Vamos falar de <span className="em">valores</span>.
        </>
      ),
      lead: 'Crédito de até 50% do valor do imóvel, de 36 a 240 meses, com taxa a partir de 1,19% ao mês + IPCA.',
    },
    {
      title: (
        <>
          Última etapa, <span className="em">prometemos</span>.
        </>
      ),
      lead: 'Seus dados para enviarmos a proposta — e você escolhe se quer atendimento automático ou humano.',
    },
  ][step - 1]

  const espera = recente ? textoEspera(recente) : null
  const motivo = recente ? textoMotivo(recente.motivo) : null

  return (
    <main>
      <section className="sec sec--cream" style={{ paddingTop: 150 }}>
        <Wrap>
          <div className="wiz">
            <div className="wleft">
              <div className="wbadge">
                <BikeBadge />
              </div>
              <div className="wpane on">
                <div className="wstepn">Passo {step}/4</div>
                <h1>{leftCopy.title}</h1>
                <p>{leftCopy.lead}</p>
              </div>
              <div className="wprog">
                {[1, 2, 3, 4].map((i) => (
                  <i key={i} className={cn(i <= step && 'on')} />
                ))}
              </div>
            </div>

            <div className="wright">
              {step === 1 ? (
                <div className="wpane on">
                  <div className="wq">Para quando você precisa do dinheiro?</div>
                  <div className="wqd">Isso ajuda a gente a te atender no ritmo certo.</div>
                  <div className="opts">
                    {URGENCY_OPTS.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        className={cn('opt', urgency === o.id && 'sel')}
                        onClick={() => setUrgency(o.id)}
                      >
                        <span>
                          {o.label}
                          <small>{o.hint}</small>
                        </span>
                        <span className="rad" />
                      </button>
                    ))}
                  </div>
                  <div className="wnav">
                    <Button
                      variant="blue"
                      arrow
                      disabled={!urgency}
                      onClick={() => go(2)}
                    >
                      Continuar
                    </Button>
                  </div>
                </div>
              ) : null}

              {step === 2 ? (
                <div className="wpane on">
                  <div className="wq">Onde fica e quanto vale o imóvel?</div>
                  <div className="wqd">Digite o CEP e complete só o número.</div>
                  <div className="fgrid">
                    <div className="fcard">
                      <label>Valor do seu imóvel</label>
                      <input
                        inputMode="numeric"
                        placeholder="R$ 400.000"
                        value={imovelStr}
                        onChange={(e) => setImovelStr(maskMoneyInput(e.target.value))}
                      />
                    </div>
                    <div className="fcard">
                      <label>CEP do imóvel</label>
                      <input
                        inputMode="numeric"
                        maxLength={9}
                        placeholder="14000-000"
                        value={cep}
                        onChange={(e) => setCep(maskCep(e.target.value))}
                      />
                    </div>
                    <div className="full whint" style={{ margin: '-4px 0 0' }}>
                      {cepStatus}
                    </div>
                    <div className="fcard full">
                      <label>Endereço</label>
                      <input
                        value={rua}
                        onChange={(e) => setRua(e.target.value)}
                        placeholder="Preenchido pelo CEP"
                      />
                    </div>
                    <div className="fcard">
                      <label>Bairro</label>
                      <input value={bairro} onChange={(e) => setBairro(e.target.value)} placeholder="—" />
                    </div>
                    <div className="fcard">
                      <label>Cidade / UF</label>
                      <CityField value={cidade} onChange={setCidade} />
                    </div>
                    <div className="fcard">
                      <label>Número</label>
                      <input
                        inputMode="numeric"
                        placeholder="123"
                        value={numero}
                        onChange={(e) => setNumero(e.target.value)}
                      />
                    </div>
                    <div className="fcard">
                      <label>Complemento (opcional)</label>
                      <input
                        placeholder="Bloco Q"
                        value={complemento}
                        onChange={(e) => setComplemento(e.target.value)}
                      />
                    </div>
                    <div className="fcard">
                      <label>O imóvel tem financiamento em aberto?</label>
                      <select value={financiado} onChange={(e) => setFinanciado(e.target.value)}>
                        <option value="nao">Não, está quitado</option>
                        <option value="sim">Sim, ainda pago financiamento</option>
                      </select>
                    </div>
                    {financiado === 'sim' ? (
                      <div className="fcard">
                        <label>Saldo devedor aproximado</label>
                        <input
                          inputMode="numeric"
                          placeholder="R$ 80.000"
                          value={saldoStr}
                          onChange={(e) => setSaldoStr(maskMoneyInput(e.target.value))}
                        />
                      </div>
                    ) : null}
                  </div>

                  <div className={cn('simneg', saldoBloqueia && 'show')}>
                    <b>Poxa, por enquanto não conseguimos seguir.</b>
                    Pelo valor informado, o saldo do financiamento fica grande demais para essa
                    operação: a quitação pode representar no máximo 60% do crédito, e o crédito vai
                    até 50% do valor do imóvel. Quando o saldo devedor diminuir, vai ser um prazer
                    refazer a simulação com você.
                  </div>
                  <div className={cn('simneg', belowMinImovel && 'show')}>
                    <b>Poxa, com esse valor ainda não dá.</b>
                    Trabalhamos com imóveis a partir de R$ 200 mil. Se o seu imóvel vale mais do que
                    o valor digitado, é só ajustar ali em cima que a gente segue com a sua
                    simulação.
                  </div>

                  <div className="wnav">
                    <Button variant="ghost-d" onClick={() => go(1)}>
                      ← Voltar
                    </Button>
                    <Button variant="blue" arrow disabled={!step2Ok} onClick={() => go(3)}>
                      Continuar
                    </Button>
                  </div>
                </div>
              ) : null}

              {step === 3 ? (
                <div className="wpane on">
                  <div className="wq">De quanto você precisa?</div>
                  <div className="wqd">A gente já ajusta ao limite do seu imóvel, se precisar.</div>
                  <div className="fgrid">
                    <div className="fcard">
                      <label>Quanto você precisa?</label>
                      <input
                        inputMode="numeric"
                        placeholder="R$ 100.000"
                        value={amountStr}
                        onChange={(e) => setAmountStr(maskMoneyInput(e.target.value))}
                      />
                    </div>
                    <div className="fcard">
                      <label htmlFor="sim-prazo">Em quantos meses?</label>
                      <input
                        id="sim-prazo"
                        inputMode="numeric"
                        maxLength={3}
                        placeholder="De 36 a 240"
                        value={prazoStr}
                        onChange={(e) => onPrazoChange(e.target.value)}
                        onBlur={onPrazoBlur}
                        aria-describedby={prazoAviso ? 'sim-prazo-aviso' : undefined}
                      />
                    </div>
                    {prazoAviso ? (
                      <div
                        id="sim-prazo-aviso"
                        className="full whint warn"
                        role="status"
                        style={{ margin: '-4px 0 0' }}
                      >
                        {prazoAviso}
                      </div>
                    ) : null}
                    <div className="fcard full">
                      <label>Valor final do crédito (ajustado ao limite)</label>
                      <input
                        readOnly
                        value={creditoFinal > 0 ? formatMoney(creditoFinal) : '—'}
                      />
                    </div>
                    <div className="full whint" style={{ margin: '-4px 0 0' }}>
                      {amount > liquido && liquido > 0
                        ? `Ajustamos para o limite de ${formatMoney(liquido)} (50% do imóvel${financiado === 'sim' ? ' menos o saldo' : ''}).`
                        : creditoFinal > 0 && creditoFinal < MIN_CRED
                          ? `O crédito mínimo é ${formatMoney(MIN_CRED)}.`
                          : null}
                    </div>
                  </div>

                  <div className="west">
                    <div className="systog" role="tablist" aria-label="Sistema de amortização">
                      <button
                        type="button"
                        className={cn('sysopt', amort === 'price' && 'on')}
                        onClick={() => setAmort('price')}
                      >
                        Parcelas fixas
                        <small>Price</small>
                      </button>
                      <button
                        type="button"
                        className={cn('sysopt', amort === 'sac' && 'on')}
                        onClick={() => setAmort('sac')}
                      >
                        Parcelas que caem
                        <small>SAC</small>
                      </button>
                    </div>
                    <div className="simr-label">1ª parcela a partir de</div>
                    <div className="simr-value">{estimate ? formatMoneyDec(estimate.primeiraParcela) : '—'}</div>
                    {estimate ? (
                      <div className="sac-evo">
                        <div className="sev">
                          <span>1ª parcela</span>
                          <b>{formatMoneyDec(estimate.primeiraParcela)}</b>
                        </div>
                        {amort === 'sac' ? (
                          <div className="sev">
                            <span>na metade</span>
                            <b>{formatMoneyDec(parcelaMeio)}</b>
                          </div>
                        ) : null}
                        <div className="sev gd">
                          <span>última</span>
                          <b>{formatMoneyDec(estimate.ultimaParcela)}</b>
                        </div>
                      </div>
                    ) : null}
                    <div className="simr-label" style={{ marginTop: 16 }}>
                      Renda necessária
                    </div>
                    <div className="simr-value" style={{ fontSize: 30 }}>
                      {estimate ? formatMoneyDec(estimate.primeiraParcela / 0.3) : '—'}
                    </div>
                    <div className="simrows">
                      <div className="simr-row">
                        <span>Limite pelo imóvel (50%)</span>
                        <b>{limite > 0 ? formatMoney(limite) : '—'}</b>
                      </div>
                      {financiado === 'sim' ? (
                        <div className="simr-row">
                          <span>(−) Quitação do financiamento</span>
                          <b>{saldo > 0 ? formatMoney(saldo) : '—'}</b>
                        </div>
                      ) : null}
                      <div className="simr-row">
                        <span>Líquido para você</span>
                        <b>
                          {estimate
                            ? formatMoney(estimate.valorLiberado)
                            : liquido > 0
                              ? formatMoney(Math.min(creditoFinal, liquido))
                              : '—'}
                        </b>
                      </div>
                      <div className="simr-row">
                        <span>(+) Custas, impostos, seguros e avaliação</span>
                        <b>
                          {estimate
                            ? formatMoney(estimate.valorCredito - estimate.valorLiberado)
                            : '—'}
                        </b>
                      </div>
                    </div>
                    <div className="simr-note" style={{ marginTop: 14 }}>
                      Parcelas calculadas pelo sistema{' '}
                      {amort === 'price' ? 'Price' : 'SAC'}, taxa de{' '}
                      {(estimate?.taxaMensal ?? JUROS_PADRAO).toLocaleString('pt-BR')}% ao mês.
                      {estimate && estimate.cetMensal !== null && estimate.cetAnual !== null
                        ? ` CET estimado ${formatPct(estimate.cetMensal)}% a.m. e ${formatPct(estimate.cetAnual)}% a.a.`
                        : ''}{' '}
                      Estimativa — valores finais sujeitos a análise.
                    </div>
                  </div>

                  <div className={cn('simneg', recusa && 'show')} role="alert">
                    <b>Poxa, com esses valores não conseguimos simular.</b>
                    {recusa}
                  </div>

                  <div className="wnav">
                    <Button variant="ghost-d" onClick={() => go(2)}>
                      ← Voltar
                    </Button>
                    <Button variant="blue" arrow disabled={!step3Ok} onClick={() => go(4)}>
                      Continuar
                    </Button>
                  </div>
                </div>
              ) : null}

              {step === 4 ? (
                <form className="wpane on" onSubmit={submitLead}>
                  <div className="wq">Para quem enviamos a proposta?</div>
                  <div className="wqd">Só a sua proposta e o contato do jeito que você preferir.</div>
                  <div className="fgrid">
                    <div className={cn('fcard', 'full', formWarn && !nome.trim() && 'err')}>
                      <label>Nome completo</label>
                      <input
                        value={nome}
                        onChange={(e) => setNome(e.target.value)}
                        placeholder="Seu nome"
                      />
                    </div>
                    <div className={cn('fcard', formWarn && tel.replace(/\D/g, '').length < 10 && 'err')}>
                      <label>Telefone / WhatsApp</label>
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={15}
                        value={tel}
                        onChange={(e) => setTel(maskPhone(e.target.value))}
                        placeholder="(16) 90000-0000"
                      />
                    </div>
                    <div className={cn('fcard', formWarn && !email.includes('@') && 'err')}>
                      <label>E-mail</label>
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="voce@email.com"
                      />
                    </div>
                    {formError ? (
                      <div className="full whint warn" style={{ margin: '-4px 0 0' }}>
                        {formError}
                      </div>
                    ) : formWarn ? (
                      <div className="full whint warn" style={{ margin: '-4px 0 0' }}>
                        Confere os campos destacados? Assim a proposta chega certinha para você. 🙂
                      </div>
                    ) : null}
                  </div>
                  <ul
                    className="simr-list"
                    style={{ border: 'none', paddingTop: 8, marginTop: 14 }}
                  >
                    <li style={{ color: 'var(--ink)' }}>Sem custo para simular</li>
                    <li style={{ color: 'var(--ink)' }}>Não afeta o seu score</li>
                    <li style={{ color: 'var(--ink)' }}>
                      Atendimento do seu jeito, humano ou automático
                    </li>
                  </ul>
                  <div className="wnav">
                    <Button type="button" variant="ghost-d" onClick={() => go(3)}>
                      ← Voltar
                    </Button>
                    <Button type="submit" variant="gold" arrow disabled={sending}>
                      {sending ? 'Enviando…' : 'Ver minha proposta'}
                    </Button>
                  </div>
                </form>
              ) : null}
            </div>
          </div>
        </Wrap>
      </section>

      {modal === 'sucesso' ? (
        <div className="pmodal">
          <div className="pmodal-back" onClick={reiniciar} />
          <div className="pmodal-card" role="dialog" aria-modal aria-labelledby="smodal-title">
            <button
              type="button"
              className="pmodal-x"
              aria-label="Fechar"
              onClick={reiniciar}
            >
              ✕
            </button>
            <div className="pmodal-check">
              <svg
                width="30"
                height="30"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
              >
                <path d="M20 6 9 17l-5-5" />
              </svg>
            </div>
            <h3 className="serif" id="smodal-title">
              Simulação enviada!
            </h3>
            <p>
              Nossa equipe vai te chamar em breve para apresentar a proposta do seu jeito. Mas,
              você já pode entrar em contato clicando no link abaixo. 💙
            </p>
            <a className="btn-whats" href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.22 3.08.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.7.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35M12.05 21.5h-.01a9.4 9.4 0 0 1-4.8-1.31l-.34-.2-3.57.94.95-3.48-.22-.36a9.4 9.4 0 0 1-1.44-5.02c0-5.2 4.24-9.43 9.44-9.43 2.52 0 4.89.98 6.67 2.77a9.37 9.37 0 0 1 2.76 6.67c0 5.2-4.24 9.43-9.44 9.43m8.03-17.46A11.27 11.27 0 0 0 12.05.72C5.79.72.7 5.8.7 12.06c0 2 .52 3.95 1.52 5.67L.6 23.6l6.02-1.58a11.3 11.3 0 0 0 5.42 1.38h.01c6.25 0 11.34-5.09 11.35-11.35 0-3.03-1.18-5.88-3.32-8.02" />
              </svg>
              Falar com a Libra no WhatsApp
            </a>
            <Button variant="ghost-d" onClick={reiniciar}>
              Fechar
            </Button>
          </div>
        </div>
      ) : null}

      {modal === 'recente' && recente ? (
        <div className="pmodal">
          <div className="pmodal-back" onClick={() => setModal(null)} />
          <div className="pmodal-card" role="dialog" aria-modal aria-labelledby="smodal-recente">
            <button
              type="button"
              className="pmodal-x"
              aria-label="Fechar"
              onClick={() => setModal(null)}
            >
              ✕
            </button>
            <div className="pmodal-check wait">
              <svg
                width="30"
                height="30"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
              >
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v5l3 2" />
              </svg>
            </div>
            <h3 className="serif" id="smodal-recente">
              Simulação já recebida
            </h3>
            <p>
              {recente.mensagem}
              {motivo ? (
                <>
                  <br />
                  {motivo}
                </>
              ) : null}
              {espera ? (
                <>
                  <br />
                  <strong>{espera}</strong>
                </>
              ) : null}
            </p>
            <Button variant="blue" arrow onClick={() => setModal(null)}>
              Entendi
            </Button>
          </div>
        </div>
      ) : null}
    </main>
  )
}
