package br.com.fisiovision.identity

import org.springframework.modulith.ApplicationModule
import org.springframework.modulith.PackageInfo

/** Contas, sessões, papéis e privacidade. Para fora, só o que está neste pacote raiz. */
@PackageInfo
@ApplicationModule(allowedDependencies = ["platform", "platform :: *", "audit"])
class IdentityModule
