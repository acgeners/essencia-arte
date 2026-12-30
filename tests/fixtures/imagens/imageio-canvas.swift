// Gera imageio-canvas.jpg: o JPEG que o canvas do Safari grava. O codificador do WebKit
// (ImageBufferUtilitiesCG.cpp, encodeImage) é o CGImageDestination do ImageIO, só com a
// qualidade; a saída traz um APP1 Exif (espaço de cor e dimensões) e um APP13 (IPTC vazio).
// A imagem é uma elipse desenhada aqui, sem nada de câmera.
//
// Uso, no macOS: swift tests/fixtures/imagens/imageio-canvas.swift
import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

let largura = 400, altura = 300
let contexto = CGContext(data: nil, width: largura, height: altura, bitsPerComponent: 8, bytesPerRow: 0,
                         space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
contexto.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1))
contexto.fill(CGRect(x: 0, y: 0, width: largura, height: altura))
contexto.setFillColor(CGColor(red: 0.8, green: 0.4, blue: 0.5, alpha: 1))
contexto.fillEllipse(in: CGRect(x: 50, y: 50, width: 200, height: 150))

let dados = CFDataCreateMutable(nil, 0)!
let destino = CGImageDestinationCreateWithData(dados, UTType.jpeg.identifier as CFString, 1, nil)!
CGImageDestinationAddImage(destino, contexto.makeImage()!, [kCGImageDestinationLossyCompressionQuality: 0.86] as CFDictionary)
CGImageDestinationFinalize(destino)
let saida = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("imageio-canvas.jpg")
try! (dados as Data).write(to: saida)
print("gravado:", saida.lastPathComponent, (dados as Data).count, "bytes")
