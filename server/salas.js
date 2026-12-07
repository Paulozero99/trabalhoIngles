
import { randomInt, randomUUID } from 'node:crypto'

const salas = new Map()

const CARACTERES = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const TAMANHO_CODIGO = 4
const LIMITE_NOME = 20

function gerarCodigo() {
    let codigo

    do {
        codigo = ''

        for (let i = 0; i < TAMANHO_CODIGO; i++) {
            codigo += CARACTERES[randomInt(CARACTERES.length)]
        }
    } while (salas.has(codigo))

    return codigo
}

export function criarSala() {
    const codigo = gerarCodigo()

    const sala = {
        codigo,
        jogadores: [],
        criadaEm: Date.now()
    }

    salas.set(codigo, sala)

    return sala
}

export function buscarSala(codigo) {
    if (typeof codigo !== 'string') {
        return null
    }

    return salas.get(codigo.trim().toUpperCase()) ?? null
}

export function adicionarJogador(codigo, nome, sessionToken) {
    if (
        typeof nome !== 'string' ||
        typeof sessionToken !== 'string' ||
        !sessionToken.trim()
    ) {
        return null
    }

    const sala = buscarSala(codigo)

    if (!sala) {
        return null
    }

    const nomeFormatado = nome.trim()

    if (
        !nomeFormatado ||
        nomeFormatado.length > LIMITE_NOME
    ) {
        return null
    }

    const jogador = {
        id: randomUUID(),
        nome: nomeFormatado,
        sessionToken,
        conectado: true
    }

    sala.jogadores.push(jogador)

    return jogador
}

export function buscarJogadorPorToken(sessionToken) {
    if (typeof sessionToken !== 'string') {
        return null
    }

    for (const sala of salas.values()) {
        const jogador = sala.jogadores.find(
            jogador => jogador.sessionToken === sessionToken
        )

        if (jogador) {
            return {
                sala,
                jogador
            }
        }
    }

    return null
}

export function marcarJogadorDesconectado(codigo, idJogador) {
    const sala = buscarSala(codigo)

    if (!sala) {
        return false
    }

    const jogador = sala.jogadores.find(
        jogador => jogador.id === idJogador
    )

    if (!jogador) {
        return false
    }

    jogador.conectado = false

    return true
}

export function marcarJogadorConectado(codigo, idJogador) {
    const sala = buscarSala(codigo)

    if (!sala) {
        return false
    }

    const jogador = sala.jogadores.find(
        jogador => jogador.id === idJogador
    )

    if (!jogador) {
        return false
    }

    jogador.conectado = true

    return true
}

export function removerJogador(codigo, idJogador) {
    const sala = buscarSala(codigo)

    if (!sala) {
        return false
    }

    const indice = sala.jogadores.findIndex(
        jogador => jogador.id === idJogador
    )

    if (indice === -1) {
        return false
    }

    sala.jogadores.splice(indice, 1)

    if (sala.jogadores.length === 0) {
        salas.delete(sala.codigo)
    }

    return true
}

export function removerSalaVazia(codigo) {
    const sala = buscarSala(codigo)

    if (!sala || sala.jogadores.length > 0) {
        return false
    }

    return salas.delete(sala.codigo)
}