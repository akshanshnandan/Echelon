"""Research adapters for deterministic Command v4 battles.

Keep the research package importable by lightweight ONNX inference without
importing Gymnasium until CommandEnv is requested explicitly.
"""

__all__ = ["CommandEnv"]


def __getattr__(name):
    if name == "CommandEnv":
        from .env import CommandEnv
        return CommandEnv
    raise AttributeError(name)
