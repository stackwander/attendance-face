# Building Entry Face Recognition: Professional and Open-Source Stacks

For entry by **enrolled employees or residents**, my production recommendation is **Suprema BioStation 3 + BioStar X**. For a custom open-source implementation, I would start with **OpenCV YuNet + SFace + a separate liveness model**.

The complete system needs: **camera → liveness check → face matching → access rules → secure door controller**.

Here are the two stack sets I would shortlist:

| Component | Professional stack — my recommended default | Open-source stack — custom development |
|---|---|---|
| **Camera / terminal** | **Suprema BioStation 3**, with RGB and infrared cameras and built-in face authentication. [Product details](https://www.supremainc.com/en/hardware/new-door-access-experience-biostation3.asp) | Dedicated entrance camera with controlled lighting, connected to a Linux edge PC. |
| **Face detection** | Built into the terminal’s proprietary AI engine. | **OpenCV YuNet** for face detection and landmarks. [Repository](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet) |
| **Identity recognition** | Built-in face matching against enrolled users. | **OpenCV SFace** for face embeddings, followed by similarity matching. [Repository](https://github.com/opencv/opencv_zoo/tree/main/models/face_recognition_sface) |
| **Liveness / anti-spoofing** | BioStation 3 supports live-face detection. Validate its performance against your entrance conditions. | **MiniFASNet / Silent-Face-Anti-Spoofing** as a starting point. Require site-specific spoof testing before allowing it to authorize entry. [Repository](https://github.com/minivision-ai/Silent-Face-Anti-Spoofing) |
| **Management software** | **BioStar X**, deployed on premises, for enrollment, access groups, schedules, monitoring, and audit logs. [Platform](https://www.supremainc.com/landing/get-started-today/biostar-x.asp) | **Python + FastAPI**, PostgreSQL for users/templates/events, and a web administration interface. Add pgvector if useful for your gallery size. |
| **Door hardware** | **Secure I/O 2**, installed inside the protected area, plus lock, door contact, exit button, and backup power. Suprema documents its connection to BioStation 3. [Installation guide](https://www.supremainc.com/uploadfiles/Technical_Resources/BioStation3_UL_IG_1.04_EN_230710.0.pdf) | Dedicated access controller with an authenticated API or **OSDP Secure Channel** integration. [libOSDP](https://github.com/osdp-dev/libosdp) provides an open-source implementation. |
| **Business integration** | BioStar X REST API for employee, visitor, and access-management workflows. [API documentation](https://docs.supremainc.com/en/developer/bsxapi) | Custom FastAPI endpoints and integrations with your employee or resident database. |
| **Main tradeoff** | Equipment and licensing costs, with less engineering and model maintenance. | Greater customization and control; your team owns integration, security, testing, and maintenance. |

**Why I favor the professional stack for a live building:** it combines the recognition terminal, enrollment, access policies, and physical door integration within one vendor ecosystem. The open-source stack is a useful pilot foundation, but its liveness performance is the main item I would require proof of before deployment.

There is also a licensing distinction: OpenCV Zoo lists **YuNet under MIT** and **SFace under Apache 2.0**. Review the exact model files and their provenance before commercial deployment. **InsightFace’s MIT code license does not cover commercial use of its supplied pretrained models**; those require separate authorization. [InsightFace licensing](https://github.com/deepinsight/insightface/tree/master/python-package)

I searched for existing solutions and found these relevant options:

| Existing solution | Type | Why consider it |
|---|---|---|
| **[Suprema BioStation 3 + BioStar X](https://www.supremainc.com/en/hardware/new-door-access-experience-biostation3.asp)** | Commercial hardware and management platform | My default shortlist choice for a new building-entry installation. |
| **[IDEMIA VisionPass SP + MorphoManager](https://na.idemia.com/wp-content/uploads/2024/08/VisionPass-SP_Brochure_2024-06_WEB.pdf)** | Commercial biometric access terminal | Uses visible, infrared, and 3D face capture; worth evaluating for demanding entrances. |
| **[CyberLink FaceMe Security](https://www.cyberlink.com/faceme/solution/security/overview)** | Commercial software platform | Supports access control through face terminals and IP cameras, with on-premises deployment. |
| **[ZKTeco SpeedFace-V5L + ZKBio CVAccess](https://www.zkteco.com/en/HybridBiometric4ZM/SpeedFace-V5L-Series)** | Commercial terminal and software | Integrated face authentication with multiple credential options. Check the exact hardware variant. |
| **[Hikvision MinMoe + HikCentral Access Control](https://pro-av.hikvision.com/sa/products/software/HikCentral-Professional-series/hikcentral-access-control/)** | Commercial terminal and software | An option when integrating access control, attendance, and intercom management. |
| **[Exadel CompreFace](https://github.com/exadel-inc/CompreFace)** | Open-source, self-hosted recognition service | Docker deployment and REST APIs. You still need to integrate liveness, access policies, and door control; check the selected model’s license. |

For either stack, I would require a pilot covering **false accepts, false rejects, photo/video spoofing, peak entry traffic, and network failure**. Use face plus badge for sensitive areas, retain a non-biometric fallback, encrypt biometric templates, and keep emergency egress independent of recognition.
