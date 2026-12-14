package br.com.fisiovision.platform

import org.springframework.modulith.ApplicationModule
import org.springframework.modulith.PackageInfo

/** Infraestrutura comum. Aberto: os módulos de domínio podem usar persistência e web daqui. */
@PackageInfo
@ApplicationModule(type = ApplicationModule.Type.OPEN)
class PlatformModule
