from __future__ import annotations

from .domains import site_for_host


class CMSSubdomainMiddleware:
    """Résout le musée courant à partir du sous-domaine de la requête."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        request.cms_site = site_for_host(request.get_host())
        return self.get_response(request)
