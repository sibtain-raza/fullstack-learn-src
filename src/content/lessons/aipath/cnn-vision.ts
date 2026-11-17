import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const cnnVision: LessonSource = {
  id: 'aip-cnn-vision',
  title: 'Computer vision foundations: convolutions, CNNs, transfer learning and vision transformers',
  level: 'Intermediate',
  summary:
    'How models see images: why convolution (local connections and shared weights) beats a dense layer on pixels, the output-size and parameter arithmetic, pooling and receptive fields, a runnable CNN versus MLP comparison on synthetic images including a shift test, the architecture lineage (LeNet to ResNet), transfer learning and augmentation as the practical default, patches and vision transformers as the bridge to multimodal models, and the data pitfalls that fool vision systems.',
  objectives: [
    'Compute convolution output sizes and parameter counts, and explain parameter sharing, locality and receptive fields',
    'Build and train a small CNN in PyTorch and compare it with an MLP on accuracy, parameters and robustness to shifts',
    'Apply transfer learning (frozen backbone, new head, fine-tuning) and data augmentation as the practical default',
    'Explain how vision transformers turn images into tokens, and why that connects vision to the language-model stack',
  ],
  sections: [
    {
      heading: 'Why images need a different layer',
      paragraphs: [
        'A greyscale image of 224 by 224 pixels is 50,176 numbers. A dense (fully connected) layer from that input to just 1,000 hidden units has 50 million weights, which is wasteful and, worse, wrong in spirit: it treats every pixel position as an unrelated input, so a cat in the top-left and the same cat in the bottom-right look like completely different problems that the network must learn separately. Two properties of images suggest a better design. **Locality**: the meaningful patterns (edges, corners, textures) are small neighbourhoods of pixels, so a unit need only look at a small window. **Translation structure**: the same pattern means the same thing wherever it appears, so the detector for "a vertical edge" should be the same everywhere. A **convolution** builds both in: a small filter (a kernel of, say, 3 by 3 weights) slides across the image, computing a weighted sum at every position, and the **same weights are reused at every position** (parameter sharing). One filter yields a **feature map** showing where its pattern occurs. A layer has many filters (output **channels**), each learning a different pattern.',
        'The arithmetic is worth knowing by heart. For input width `n`, kernel `k`, padding `p` and stride `s`, the output width is `floor((n + 2p − k) / s) + 1`. With `k = 3`, `p = 1`, `s = 1` the size is preserved ("same" padding); with stride 2 it halves. A convolution layer from `C_in` to `C_out` channels with a `k × k` kernel has `k × k × C_in × C_out` weights plus `C_out` biases, independent of the image size: a 3 by 3 convolution from 3 channels to 16 has `3×3×3×16 + 16 = 448` parameters. **Pooling** (usually max pooling over 2 by 2 windows) downsamples by keeping the strongest response in each window, which shrinks the maps, saves computation and gives some tolerance to small shifts. As layers stack, each unit sees a larger region of the original image, its **receptive field**: two 3 by 3 convolutions give 5 by 5; pooling grows the field faster. Early layers therefore learn edges and colours, middle layers textures and parts, and late layers object-level patterns, a hierarchy that deep vision models show consistently.',
        'A convolutional network (CNN) is a stack of convolution, nonlinearity and pooling layers followed by a small classifier. The lineage, from my recollection of the literature (verify years and details), runs: **LeNet** (1990s) for digits; **AlexNet** (2012), which won ImageNet with a deep CNN trained on GPUs and began the modern era; **VGG** (2014), showing that stacks of small 3 by 3 filters work well; **ResNet** (2015), whose skip connections (the residual idea from the training lesson) made networks of over a hundred layers trainable and remain a standard backbone; and efficient families such as MobileNet and EfficientNet for phones and edge devices. You almost never design one from scratch: you start from a pretrained backbone, which is the next section. The code below builds a small CNN and an MLP on synthetic images (no downloads), compares their parameter counts and accuracy, and tests what happens when the images are shifted.',
      ],
      code: [
        {
          lang: 'python',
          file: 'cnn_vs_mlp.py',
          code: `import torch
import torch.nn as nn
import torch.nn.functional as F

torch.manual_seed(0)


def make_images(n: int, size: int = 16):
    """Class 0: a horizontal bar, 1: a vertical bar, 2: a diagonal. Random position plus noise. Pure synthetic: no downloads."""
    X = torch.zeros(n, 1, size, size)
    y = torch.randint(0, 3, (n,))
    for i in range(n):
        k = int(torch.randint(2, size - 2, (1,)))
        if y[i] == 0:
            X[i, 0, k, 2:size - 2] = 1
        elif y[i] == 1:
            X[i, 0, 2:size - 2, k] = 1
        else:
            for j in range(2, size - 2):
                X[i, 0, j, min(size - 1, max(0, j + k - size // 2))] = 1
    return X + 0.3 * torch.randn_like(X), y


class SmallCNN(nn.Module):
    def __init__(self):
        super().__init__()
        self.c1 = nn.Conv2d(1, 8, kernel_size=3, padding=1)       # 8 filters of 3x3, shared across every position
        self.c2 = nn.Conv2d(8, 16, kernel_size=3, padding=1)
        self.fc = nn.Linear(16 * 4 * 4, 3)

    def forward(self, x):
        x = F.max_pool2d(F.relu(self.c1(x)), 2)                   # 16 -> 8: keep the strongest response in each 2x2 window
        x = F.max_pool2d(F.relu(self.c2(x)), 2)                   # 8 -> 4
        return self.fc(x.flatten(1))


def n_params(m): return sum(p.numel() for p in m.parameters())


Xtr, ytr = make_images(1500)
Xva, yva = make_images(500)
cnn = SmallCNN()
mlp = nn.Sequential(nn.Flatten(), nn.Linear(256, 256), nn.ReLU(), nn.Linear(256, 3))
print("params: cnn", n_params(cnn), "| mlp", n_params(mlp))


def fit(model, epochs=15):
    opt = torch.optim.Adam(model.parameters(), lr=3e-3)
    for _ in range(epochs):
        perm = torch.randperm(len(Xtr))
        for i in range(0, len(Xtr), 64):
            idx = perm[i:i + 64]
            loss = F.cross_entropy(model(Xtr[idx]), ytr[idx])
            opt.zero_grad(); loss.backward(); opt.step()
    with torch.no_grad():
        return (model(Xva).argmax(1) == yva).float().mean().item()


print("val acc cnn", round(fit(cnn), 3), "| mlp", round(fit(mlp), 3))

# shift every validation image 3 pixels right (wrap-around): the convolutional net is less thrown by it
shifted = torch.roll(Xva, shifts=3, dims=3)
with torch.no_grad():
    print("shifted acc cnn", round((cnn(shifted).argmax(1) == yva).float().mean().item(), 3),
          "| mlp", round((mlp(shifted).argmax(1) == yva).float().mean().item(), 3))


def receptive_field(layers):                                       # layers: [(kernel, stride)]
    rf, jump = 1, 1
    for k, s in layers:
        rf += (k - 1) * jump
        jump *= s
    return rf

print("receptive field:", receptive_field([(3, 1), (2, 2), (3, 1), (2, 2)]))       # 10 pixels wide`,
        },
      ],
    },
    {
      heading: 'Transfer learning, augmentation and vision transformers',
      paragraphs: [
        'Training a vision model from scratch needs a large labelled dataset and a lot of compute. The practical default is **transfer learning**: start from a backbone pretrained on a large image dataset (ImageNet-trained ResNets and EfficientNets are the classic choices, and newer self-supervised and vision-transformer backbones are on the Hugging Face Hub and in `torchvision` and `timm`), then adapt it to your task. The usual recipe, in increasing cost: **(1) feature extraction**: freeze the backbone, replace the final layer with a new head for your classes and train only the head, which works with a few hundred labelled images and trains in minutes on a CPU or a free GPU; **(2) fine-tuning**: unfreeze some or all backbone layers and train with a small learning rate (often 10 to 100 times smaller than for the head) once the head is trained, which usually gives the best accuracy when you have thousands of images; **(3) full training**: only for very different domains (medical or satellite imagery may behave differently from natural photos) with plenty of data. Preprocess with the **same normalisation and resolution** the backbone was trained with (mean and standard deviation per channel; resize and crop rules), a frequent silent bug.',
        '**Data augmentation** creates label-preserving variations during training (random crops, flips where appropriate, small rotations, colour jitter, blur, cutout), which acts as regularisation and teaches invariances you actually want. Choose augmentations that match reality: horizontal flips are fine for cats and wrong for digits or text; heavy colour changes can destroy information when colour is the signal (ripe versus unripe fruit). Apply them to the training set only, never to validation. Beyond classification, the same backbones power **object detection** (boxes and labels; evaluated with intersection over union (IoU) and mean average precision), **segmentation** (a label per pixel), **OCR and document understanding**, and **embeddings** for image search. The metrics, losses and architectures differ, but the transfer-learning habit is the same.',
        'The **vision transformer (ViT)** (Dosovitskiy et al., 2020, as I recall it) applies the transformer of the attention lesson directly to images. Cut the image into fixed-size **patches** (16 by 16 pixels is the usual choice, so a 224 by 224 image becomes 196 patches), flatten and linearly project each patch into an embedding vector, add position information, prepend a classification token, and feed the sequence into a standard transformer encoder. A patch is to a ViT what a token is to a language model. With enough pretraining data, ViTs match or beat CNNs, and, importantly for this path, they make an image look like a sequence of tokens. That is the bridge to **multimodal models**: encode an image into patch embeddings with a vision transformer, project them into the language model\'s embedding space, and let the language model attend over image tokens and text tokens together, the idea behind vision-language models, taught in the next lesson. **CLIP** (Radford et al., 2021) trains an image encoder and a text encoder so that matching image and caption embeddings are close, which gives zero-shot classification and image search with the contrastive ideas of the embeddings lesson.',
        'Vision systems fail in characteristic ways. **Shortcut learning**: the model uses a spurious cue that correlates with the label in your data (a hospital watermark that predicts the diagnosis, grass in the background that predicts "cow") and fails when the cue changes. **Distribution shift**: different cameras, lighting, resolution or demographics at deployment than in training. **Leakage**: near-duplicate images (frames of the same video, the same product photographed twice) split across train and validation inflate the score; split by group (patient, product, video), not by image. **Label noise** and class imbalance, as in the generalisation lesson. And **adversarial inputs**: small perturbations can fool classifiers, which matters for safety-critical uses. Use the tools you already have: slice-based evaluation by camera, lighting and region, a golden set of hard cases, error analysis of failures by looking at them, and monitoring for drift in image statistics after deployment.',
      ],
      code: [
        {
          lang: 'python',
          file: 'transfer_learning.py',
          code: `# Transfer learning sketch with torchvision. NOT executed in this lesson's checks: it downloads pretrained weights.
import torch
import torch.nn as nn
from torchvision import models, transforms

weights = models.ResNet18_Weights.DEFAULT                       # check the current torchvision API: weight names change between versions
backbone = models.resnet18(weights=weights)
for p in backbone.parameters():
    p.requires_grad = False                                     # (1) feature extraction: freeze everything
backbone.fc = nn.Linear(backbone.fc.in_features, 5)            # new head for YOUR 5 classes; only this layer trains

preprocess = weights.transforms()                               # the SAME resize, crop and normalisation the backbone was trained with

train_aug = transforms.Compose([                                # augmentation for training only; match it to reality
    transforms.RandomResizedCrop(224, scale=(0.7, 1.0)),
    transforms.ColorJitter(0.2, 0.2, 0.2),
    transforms.ToTensor(),
    transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
])

opt = torch.optim.AdamW(backbone.fc.parameters(), lr=1e-3)

# (2) later, fine-tune: unfreeze the last block with a much smaller learning rate than the head
for p in backbone.layer4.parameters():
    p.requires_grad = True
opt = torch.optim.AdamW([
    {"params": backbone.fc.parameters(), "lr": 1e-3},
    {"params": backbone.layer4.parameters(), "lr": 1e-5},
])

# split train/validation BY GROUP (patient, product, video), never by image, or near-duplicates leak and inflate the score`,
        },
      ],
      walkthrough: {
        title: 'Building a product-photo quality checker with transfer learning',
        steps: [
          '**Task:** a marketplace wants to flag seller photos that are blurry, dark or show a hand instead of the product. There are 3,000 labelled photos across 6 classes (good, blurry, dark, hand, cluttered, watermarked) and a team with one GPU.',
          '**Split correctly.** Photos of the same listing are near-duplicates, so the team splits by **listing id**: 2,100 train, 450 validation, 450 test. A first random split by image had scored 97% and the group split scores 88%, which is the honest number.',
          '**Baseline by feature extraction.** A frozen pretrained ResNet-18 with a new head trains in four minutes and reaches 84%. Confusion shows "blurry" and "dark" are well separated while "cluttered" is confused with "good".',
          '**Fine-tune.** Unfreezing the last block with a learning rate 100 times smaller than the head\'s raises validation accuracy to 90%. Augmentation uses random crops and mild colour jitter, but no brightness augmentation strong enough to turn "good" photos into "dark" ones, which would corrupt the labels.',
          '**Look at errors.** They view 60 misclassified images and find a shortcut: most watermarked photos in the training set came from one seller, so the model keyed on that seller\'s backgrounds. They add watermarked photos from other sellers and a slice-based evaluation by seller, and the watermark class recall on unseen sellers rises from 52% to 83%.',
          '**Ship carefully.** The model flags rather than blocks; low-confidence photos go to a human; image statistics (brightness, resolution) are monitored for drift; and the golden set of hard photos, plus slices by camera type, runs in CI whenever the model changes. They also record the preprocessing in code with the model, since mismatched normalisation had silently cost four points in an earlier test.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Split by group, not by image',
        body: 'Near-duplicate images in both train and validation make the score look better than it is. Split by the real-world unit (listing, patient, video) so the validation set tests generalisation.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Stanford\'s CS231n course notes (convolutional networks for visual recognition) are the standard free reference for this material, and the fast.ai practical deep-learning course teaches transfer learning hands-on (both named from memory, so check their current versions). The `torchvision` and `timm` documentation list pretrained models, the original ViT and CLIP papers are on arXiv (verify titles and identifiers before citing), and Sebastian Raschka\'s and Andrej Karpathy\'s material in the deep-learning track repositories (verified to exist) show building networks from scratch. The next lesson uses these encoders inside multimodal applications.',
      ],
    },
  ],
  takeaways: [
    'Convolution exploits locality and translation structure: small filters with shared weights slide over the image, giving far fewer parameters than a dense layer and some robustness to shifts.',
    'Output width is floor((n + 2p − k) / s) + 1; a conv layer has k×k×C_in×C_out weights plus C_out biases; receptive fields grow with depth and pooling.',
    'Use transfer learning: freeze a pretrained backbone and train a new head, then fine-tune with a smaller learning rate; match the backbone\'s preprocessing exactly.',
    'Augment training data with label-preserving changes that match reality, and never augment validation.',
    'Vision transformers cut images into patches treated as tokens, which is the bridge to multimodal language models; CLIP aligns image and text embeddings.',
    'Guard against shortcut learning, distribution shift and leakage: split by group, evaluate by slice and look at errors.',
  ],
  recall: [
    {
      prompt: 'What two image properties motivate convolutions?',
      answer: 'Locality (patterns are small neighbourhoods) and translation structure (the same pattern means the same thing anywhere), implemented by sliding shared filters.',
    },
    {
      prompt: 'How many parameters does a 3x3 convolution from 3 to 16 channels have?',
      answer: '3 × 3 × 3 × 16 weights plus 16 biases, which is 448, independent of the image size.',
    },
    {
      prompt: 'Describe the three levels of transfer learning.',
      answer: 'Freeze the backbone and train a new head; then fine-tune some or all layers with a smaller learning rate; train fully only for very different domains with lots of data.',
    },
    {
      prompt: 'How does a vision transformer turn an image into a sequence?',
      answer: 'It cuts the image into fixed-size patches, projects each into an embedding, adds position information and a class token, and feeds the patches to a transformer like tokens.',
    },
    {
      prompt: 'Why split vision data by group and not by image?',
      answer: 'Near-duplicate images of the same listing, patient or video would appear in both train and validation and inflate the score.',
    },
  ],
  exercises: [
    {
      title: 'Train, break and fix a vision classifier',
      prompt:
        '(1) Run the CNN versus MLP script and record parameters, validation accuracy and shifted accuracy. (2) Change the kernel size, number of filters and pooling and report the effect on accuracy and parameters. (3) Collect a small real dataset (150 or more photos in 3 or 4 classes, for example your own desk objects) and split it by scene, not by photo. (4) Train a frozen-backbone transfer model and then fine-tune the last block, reporting both accuracies. (5) Introduce a deliberate shortcut (photograph one class always on a white background) and show it fail on a different background, then fix it with new data. (6) Add three augmentations and report which helped and which hurt.',
      hints: [
        'Verify the output size of each layer with a dummy tensor before training.',
        'Keep a small group-split test set untouched until the end.',
        'Look at 30 misclassified images and write what they have in common.',
        'Use the weights\' own `transforms()` to avoid normalisation mismatches.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'shapes.py',
          code: `import torch
import torch.nn as nn

def conv_out(n, k, p=0, s=1):
    return (n + 2 * p - k) // s + 1

assert conv_out(32, 5, p=2) == 32          # "same" padding keeps the size
assert conv_out(32, 3, p=1, s=2) == 16     # stride 2 halves it

layer = nn.Conv2d(3, 16, kernel_size=3)
assert sum(p.numel() for p in layer.parameters()) == 3 * 3 * 3 * 16 + 16   # 448

x = torch.zeros(1, 3, 32, 32)
print(layer(x).shape)                      # torch.Size([1, 16, 30, 30]) with no padding: (32 - 3) + 1 = 30`,
        },
      ],
      explanation:
        'Checking shapes and parameter counts by formula and by code builds the habit of debugging architectures without guessing. The dataset exercises show why splitting and shortcut checks matter more than the model.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A CNN versus MLP comparison with shape and parameter checks, a transfer-learning classifier on a small real dataset split by group, a demonstrated and fixed shortcut, and an augmentation ablation.',
    minutes: 180,
    steps: [
      'Run the synthetic comparison, record parameters, accuracy and shifted accuracy, and vary the architecture.',
      'Build a small real image dataset with at least 3 classes and split it by scene or source.',
      'Train a frozen-backbone model and a fine-tuned model, and report accuracy per class and the confusion matrix.',
      'Create and then repair a shortcut with new data, measuring accuracy on an unseen background.',
      'Run the augmentation ablation and write down which augmentations matched reality and which did not.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'A 3x3 convolution maps 3 input channels to 16 output channels and has biases. How many parameters does it have?',
      [
        '448',
        '432',
        '144',
        '16',
      ],
      0,
      '3 × 3 × 3 × 16 = 432 weights plus 16 biases gives 448.',
      `print(3*3*3*16 + 16)`,
    ),
    q(
      undefined,
      'Why does a convolutional layer need far fewer parameters than a dense layer on the same image?',
      [
        'The same small filter is reused at every position',
        'It ignores most of the pixels in each of the input images',
        'It stores the weights using fewer bits than a dense layer',
        'It is trained on fewer images than a dense layer would be',
      ],
      0,
      'Parameter sharing means one small set of weights is applied across the whole image, so the count does not depend on image size.',
    ),
    q(
      'Predict the output',
      'The input width is 32, the kernel is 3, the padding is 1 and the stride is 2. What is the output width?',
      [
        '16',
        '32',
        '15',
        '17',
      ],
      0,
      'floor((32 + 2 - 3) / 2) + 1 = floor(15.5) + 1 = 16.',
      `n, k, p, s = 32, 3, 1, 2\nprint((n + 2*p - k)//s + 1)`,
    ),
    q(
      'Spot the bug',
      'A fine-tuned classifier scores 98% on validation but 80% in production. Images of the same product appear in both train and validation. What is wrong?',
      [
        'A random split by image leaked near-duplicates, so the validation score is inflated',
        'The validation set was too small, so every score has to be rounded up',
        'The pretrained backbone cannot be fine-tuned by using a small learning rate',
        'Production images are always larger, and larger images lower accuracy',
      ],
      0,
      'Splitting by the real-world unit (product, listing, patient) prevents near-duplicates from crossing the split.',
      `train_test_split(images, labels, test_size=0.2)   # several photos per product`,
    ),
    q(
      undefined,
      'You fine-tune a pretrained backbone. Which learning-rate choice is usual?',
      [
        'A much smaller rate for backbone layers than for the new head',
        'The same large rate for every layer to speed up training',
        'A zero rate for the head and a large rate for the backbone',
        'A rate that grows each epoch until the loss becomes nan',
      ],
      0,
      'Pretrained weights are already good, so they need gentle updates, while the new head starts random and can learn faster.',
    ),
    q(
      undefined,
      'What connects vision transformers to multimodal language models?',
      [
        'Image patches become embeddings that behave like tokens in the same transformer stack',
        'Images are first converted to a long string of plain English words',
        'Language models can read pixels directly with no encoder at all',
        'Vision transformers are only used to compress images before storage',
      ],
      0,
      'Patch embeddings can be projected into a language model\'s embedding space and attended to with the text tokens.',
    ),
  ],
};
