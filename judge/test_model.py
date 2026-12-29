"""Optional synthetic integration check. Run as a script in the built image (CPU)."""


def check():
    import tempfile
    from pathlib import Path

    import torch
    from peft import LoraConfig, get_peft_model
    from tokenizers import Tokenizer, models, pre_tokenizers
    from transformers import LlamaConfig, LlamaModel, PreTrainedTokenizerFast

    import seen_format
    from model import Ensemble, Inputs, TorchScorer, base_name, head, load_net

    torch.manual_seed(9)
    with tempfile.TemporaryDirectory() as d:
        path = Path(d)
        tok = Tokenizer(models.WordLevel({"[UNK]": 0, "[PAD]": 1, "hello": 2}, unk_token="[UNK]"))
        tok.pre_tokenizer = pre_tokenizers.Whitespace()
        PreTrainedTokenizerFast(
            tokenizer_object=tok, pad_token="[PAD]", unk_token="[UNK]"
        ).save_pretrained(path)
        cfg = LlamaConfig(
            vocab_size=3,
            hidden_size=32,
            intermediate_size=64,
            num_hidden_layers=2,
            num_attention_heads=2,
            num_key_value_heads=2,
            max_position_embeddings=512,
        )
        LlamaModel(cfg).save_pretrained(path)
        net = get_peft_model(
            LlamaModel.from_pretrained(path),
            LoraConfig(r=2, target_modules=["q_proj"], init_lora_weights=False),
        )
        adapter = path / "adapter"
        net.save_pretrained(adapter)
        h = torch.nn.Linear(32, 1)
        torch.save(h.state_dict(), adapter / "head.pt")
        assert base_name(adapter) == str(path)
        model = TorchScorer.__new__(TorchScorer)
        model.inputs = Inputs(path, "text")
        model.device = torch.device("cpu")
        model.proj = head(adapter)
        model.tokens = model.inputs.max_length
        model.net = load_net(str(adapter), str(path), "cpu")
        examples = ["hello", "another word", " x" * 900, "hello hello", "hello"]
        ids = model.inputs(examples)
        end = model.inputs.tk(seen_format.END, add_special_tokens=False)["input_ids"]
        assert len(ids[2]) <= model.inputs.max_length and ids[2][-len(end) :] == end
        expected = [model([s])[0] for s in examples]
        actual = Ensemble([model, model])(examples)
        assert max(abs(x - y) for x, y in zip(actual, expected)) < 0.01
        assert actual[0] == actual[-1]
        assert Ensemble([lambda t: [2.0], lambda t: [6.0]], [(1.0, 2.0), (0.0, 4.0)])(
            ["hello"]
        ) == [1.0]
        # No GPU, no downloads: verify both structured and plain inputs take
        # the same padded last-token path, including a long history.
        model.inputs = Inputs(path, "context")
        model.tokens = model.inputs.max_length
        rows = [
            "hello",
            {"text": "hello", "earlier": ["a b " * 400] * 5},
            {"text": "another", "pictures": 1, "quoted": "hello"},
        ]
        assert all(len(row) <= model.tokens for row in model.inputs(rows))
        z = model(rows)
        assert len(z) == 3 and torch.isfinite(torch.tensor(z)).all()
    print("model check passed")


if __name__ == "__main__":
    check()
